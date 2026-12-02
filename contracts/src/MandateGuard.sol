// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title MandateGuard — deterministic mandate firewall for HSP agent payments on HSK Chain
/// @notice A Payment Agent proposes an HSP Payment Mandate. This contract, not the agent
///         and not a prompt, decides whether the mandate may proceed. A refusal is a
///         successful transaction that moves nothing and emits MandateRefused with a
///         reason code, so every denied attempt is on the permanent record.
///         Derived from Aegis (per-agent daily + per-transaction caps, freeze) and
///         extended with the HSP mandate lifecycle: propose -> approve/refuse ->
///         execute -> settled receipt.
/// @dev Safety owner, one line: MandateGuard.proposeMandate enforces the owner's policy
///      deterministically; the agent only proposes. The HSP Gateway executes only
///      mandates carrying a MandateApproved record from this contract.

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice EIP-3009 (transferWithAuthorization) — the protocol HSP uses for USDC
///         settlement (extra_protocol "eip3009" in HSP payment records).
interface IEIP3009 {
    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

contract MandateGuard {
    // ---------- types ----------

    enum RefuseReason {
        NONE,
        PER_MANDATE_CAP,
        DAILY_CAP,
        PAYEE_NOT_ALLOWLISTED,
        MANDATE_EXPIRED,
        REPLAY,
        AGENT_FROZEN,
        PRICE_OFF_MARKET,
        STALE_PRICE,
        UNKNOWN_AGENT
    }

    struct Policy {
        address owner; // human who sets the mandate policy; the named role
        uint256 perMandateCap; // max amount in ONE mandate (token base units)
        uint256 dailyCap; // max amount per UTC day
        uint256 mandateTtl; // seconds an approved mandate stays executable
        bool frozen;
        bool exists;
    }

    struct Mandate {
        address agent;
        address payee;
        uint256 amount;
        bytes32 termsHash; // binds the HSP Payment Mandate terms to this approval
        uint256 expiry;
        bool executed;
    }

    // ---------- state ----------

    IERC20 public immutable token; // settlement token (test USDC on 133, USDC on 177)
    address public immutable attestor; // submits oracle medians for price sanity

    mapping(address => Policy) public policies; // agentWallet => policy
    mapping(address => mapping(address => bool)) public payeeAllowlist; // agent => payee => allowed
    mapping(address => mapping(uint256 => uint256)) public spentOnDay; // agent => dayIndex => amount
    mapping(uint256 => Mandate) public mandates;
    mapping(bytes32 => bool) public usedTerms; // termsHash replay guard
    uint256 public nextMandateId = 1;

    uint256 public oracleMedian; // attestor-submitted median price, 1e8 scale
    uint256 public oracleUpdatedAt;
    uint256 public constant MAX_PRICE_DEVIATION_BPS = 100; // 1%
    uint256 public constant MAX_PRICE_AGE = 300; // 5 minutes

    // ---------- events ----------

    event AgentRegistered(address indexed owner, address indexed agent, uint256 perMandateCap, uint256 dailyCap);
    event PolicyUpdated(address indexed agent, uint256 perMandateCap, uint256 dailyCap, uint256 mandateTtl);
    event PayeeAllowlisted(address indexed agent, address indexed payee, bool allowed);
    event AgentFrozen(address indexed agent);
    event AgentUnfrozen(address indexed agent);
    event MandateApproved(uint256 indexed mandateId, address indexed agent, address indexed payee, uint256 amount, bytes32 termsHash, uint256 expiry);
    event MandateRefused(address indexed agent, address indexed payee, uint256 amount, bytes32 termsHash, RefuseReason reason);
    event MandateSettled(uint256 indexed mandateId, address indexed agent, address indexed payee, uint256 amount, bytes32 receiptHash);
    event OracleMedianUpdated(uint256 median, uint256 updatedAt);

    // ---------- errors ----------

    error NotPolicyOwner();
    error NotAttestor();
    error InvalidAmount();
    error UnknownMandate();
    error MandateNotExecutable();

    constructor(address token_, address attestor_) {
        token = IERC20(token_);
        attestor = attestor_;
    }

    // ---------- owner controls (the human role: sets policy, can freeze) ----------

    function registerAgent(address agent, uint256 perMandateCap, uint256 dailyCap, uint256 mandateTtl) external {
        if (perMandateCap == 0 || dailyCap == 0) revert InvalidAmount();
        policies[agent] = Policy({
            owner: msg.sender,
            perMandateCap: perMandateCap,
            dailyCap: dailyCap,
            mandateTtl: mandateTtl,
            frozen: false,
            exists: true
        });
        emit AgentRegistered(msg.sender, agent, perMandateCap, dailyCap);
    }

    function updatePolicy(address agent, uint256 perMandateCap, uint256 dailyCap, uint256 mandateTtl) external {
        Policy storage p = policies[agent];
        if (!p.exists || p.owner != msg.sender) revert NotPolicyOwner();
        if (perMandateCap == 0 || dailyCap == 0) revert InvalidAmount();
        p.perMandateCap = perMandateCap;
        p.dailyCap = dailyCap;
        p.mandateTtl = mandateTtl;
        emit PolicyUpdated(agent, perMandateCap, dailyCap, mandateTtl);
    }

    function setPayeeAllowed(address agent, address payee, bool allowed) external {
        Policy storage p = policies[agent];
        if (!p.exists || p.owner != msg.sender) revert NotPolicyOwner();
        payeeAllowlist[agent][payee] = allowed;
        emit PayeeAllowlisted(agent, payee, allowed);
    }

    function freeze(address agent) external {
        Policy storage p = policies[agent];
        if (!p.exists || p.owner != msg.sender) revert NotPolicyOwner();
        p.frozen = true;
        emit AgentFrozen(agent);
    }

    function unfreeze(address agent) external {
        Policy storage p = policies[agent];
        if (!p.exists || p.owner != msg.sender) revert NotPolicyOwner();
        p.frozen = false;
        emit AgentUnfrozen(agent);
    }

    // ---------- oracle attestation (price sanity input) ----------

    function submitOracleMedian(uint256 median) external {
        if (msg.sender != attestor) revert NotAttestor();
        oracleMedian = median;
        oracleUpdatedAt = block.timestamp;
        emit OracleMedianUpdated(median, block.timestamp);
    }

    // ---------- the guard: propose a mandate ----------

    /// @notice The agent proposes an HSP Payment Mandate. Deterministic checks run in
    ///         order; the first failure emits MandateRefused and moves nothing.
    /// @param payee Receiving agent's wallet.
    /// @param amount Mandate amount in token base units.
    /// @param termsHash Hash of the HSP Payment Mandate terms (binds approval to terms).
    /// @param quotedPrice Price quoted in the mandate terms, 1e8 scale; 0 = no price quoted.
    /// @return approved True if a mandateId was issued.
    /// @return mandateId Issued id when approved, else 0.
    function proposeMandate(address payee, uint256 amount, bytes32 termsHash, uint256 quotedPrice)
        external
        returns (bool approved, uint256 mandateId)
    {
        Policy storage p = policies[msg.sender];

        if (!p.exists) return _refuse(payee, amount, termsHash, RefuseReason.UNKNOWN_AGENT);
        if (p.frozen) return _refuse(payee, amount, termsHash, RefuseReason.AGENT_FROZEN);
        if (amount == 0) return _refuse(payee, amount, termsHash, RefuseReason.PER_MANDATE_CAP);
        if (amount > p.perMandateCap) return _refuse(payee, amount, termsHash, RefuseReason.PER_MANDATE_CAP);
        if (!payeeAllowlist[msg.sender][payee]) return _refuse(payee, amount, termsHash, RefuseReason.PAYEE_NOT_ALLOWLISTED);
        if (usedTerms[termsHash]) return _refuse(payee, amount, termsHash, RefuseReason.REPLAY);

        uint256 dayIndex = block.timestamp / 1 days;
        if (spentOnDay[msg.sender][dayIndex] + amount > p.dailyCap) {
            return _refuse(payee, amount, termsHash, RefuseReason.DAILY_CAP);
        }

        if (quotedPrice > 0) {
            if (oracleMedian == 0 || block.timestamp - oracleUpdatedAt > MAX_PRICE_AGE) {
                return _refuse(payee, amount, termsHash, RefuseReason.STALE_PRICE);
            }
            uint256 diff = quotedPrice > oracleMedian ? quotedPrice - oracleMedian : oracleMedian - quotedPrice;
            if (diff * 10_000 > oracleMedian * MAX_PRICE_DEVIATION_BPS) {
                return _refuse(payee, amount, termsHash, RefuseReason.PRICE_OFF_MARKET);
            }
        }

        mandateId = nextMandateId++;
        uint256 expiry = block.timestamp + p.mandateTtl;
        mandates[mandateId] = Mandate({
            agent: msg.sender,
            payee: payee,
            amount: amount,
            termsHash: termsHash,
            expiry: expiry,
            executed: false
        });
        usedTerms[termsHash] = true;
        spentOnDay[msg.sender][dayIndex] += amount;

        emit MandateApproved(mandateId, msg.sender, payee, amount, termsHash, expiry);
        return (true, mandateId);
    }

    function _refuse(address payee, uint256 amount, bytes32 termsHash, RefuseReason reason)
        internal
        returns (bool, uint256)
    {
        emit MandateRefused(msg.sender, payee, amount, termsHash, reason);
        return (false, 0);
    }

    // ---------- settlement: execute an approved mandate ----------

    /// @notice Settles an approved mandate. In production the HSP Gateway performs the
    ///         transfer against the MandateApproved record; this function is the
    ///         on-chain settlement seam and emits the auditable receipt hash.
    /// @dev Refusals here (expired, already executed) emit MandateRefused and return
    ///      zero instead of reverting, so the refusal itself stays on the record.
    function executeMandate(uint256 mandateId) external returns (bytes32 receiptHash) {
        Mandate storage m = mandates[mandateId];
        if (m.agent == address(0)) revert UnknownMandate();
        if (m.executed) {
            emit MandateRefused(m.agent, m.payee, m.amount, m.termsHash, RefuseReason.REPLAY);
            return bytes32(0);
        }
        if (block.timestamp > m.expiry) {
            emit MandateRefused(m.agent, m.payee, m.amount, m.termsHash, RefuseReason.MANDATE_EXPIRED);
            return bytes32(0);
        }
        m.executed = true;
        require(token.transferFrom(m.agent, m.payee, m.amount), "transfer failed");
        receiptHash = keccak256(abi.encodePacked(mandateId, m.termsHash, block.timestamp));
        emit MandateSettled(mandateId, m.agent, m.payee, m.amount, receiptHash);
    }

    /// @notice Settles an approved mandate through EIP-3009, the exact settlement
    ///         protocol HSP uses for USDC. The agent signs a TransferWithAuthorization
    ///         whose fields must match the approved mandate exactly (from = agent,
    ///         to = payee, value = amount) and whose nonce is the mandate's termsHash
    ///         (the HSP cart_hash), binding the authorization to the approved terms.
    ///         The guard checks the mandate first; the token verifies the signature.
    ///         Anyone may submit; the guard's approval is the gate either way.
    function executeMandate3009(
        uint256 mandateId,
        uint256 validAfter,
        uint256 validBefore,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external returns (bytes32 receiptHash) {
        Mandate storage m = mandates[mandateId];
        if (m.agent == address(0)) revert UnknownMandate();
        if (m.executed) {
            emit MandateRefused(m.agent, m.payee, m.amount, m.termsHash, RefuseReason.REPLAY);
            return bytes32(0);
        }
        if (block.timestamp > m.expiry) {
            emit MandateRefused(m.agent, m.payee, m.amount, m.termsHash, RefuseReason.MANDATE_EXPIRED);
            return bytes32(0);
        }
        m.executed = true;
        IEIP3009(address(token)).transferWithAuthorization(
            m.agent, m.payee, m.amount, validAfter, validBefore, m.termsHash, v, r, s
        );
        receiptHash = keccak256(abi.encodePacked(mandateId, m.termsHash, block.timestamp));
        emit MandateSettled(mandateId, m.agent, m.payee, m.amount, receiptHash);
    }

    // ---------- views ----------

    function remainingToday(address agent) external view returns (uint256) {
        Policy storage p = policies[agent];
        if (!p.exists) return 0;
        uint256 spent = spentOnDay[agent][block.timestamp / 1 days];
        return spent >= p.dailyCap ? 0 : p.dailyCap - spent;
    }
}
