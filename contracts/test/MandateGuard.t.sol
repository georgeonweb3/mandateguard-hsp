// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MandateGuard} from "../src/MandateGuard.sol";
import {TestUSDC} from "../src/TestUSDC.sol";

interface Vm {
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
    function expectEmit(bool checkTopic1, bool checkTopic2, bool checkTopic3, bool checkData) external;
    function sign(uint256 privateKey, bytes32 digest) external returns (uint8 v, bytes32 r, bytes32 s);
    function addr(uint256 privateKey) external returns (address);
}

/// @notice MandateGuard test suite. Self-contained (no forge-std): raw cheatcode
///         interface + plain asserts. Coverage: approval + settlement happy path,
///         every refusal reason, replay, expiry, daily-cap accumulation, split
///         attack, freeze, price sanity, double-execute.
contract MandateGuardTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    TestUSDC token;
    MandateGuard guard;

    address owner = address(0xA11CE);
    address agent = address(0xA6E17);
    address payee = address(0xBEEF);
    address attackerWallet = address(0xBAD);
    address attestor = address(0xA77E57);

    uint256 constant CAP = 100e6; // 100 tUSDC per mandate
    uint256 constant DAILY = 250e6; // 250 tUSDC per day
    uint256 constant TTL = 3600;

    event MandateApproved(uint256 indexed mandateId, address indexed agent, address indexed payee, uint256 amount, bytes32 termsHash, uint256 expiry);
    event MandateRefused(address indexed agent, address indexed payee, uint256 amount, bytes32 termsHash, MandateGuard.RefuseReason reason);
    event MandateSettled(uint256 indexed mandateId, address indexed agent, address indexed payee, uint256 amount, bytes32 receiptHash);

    function setUp() public {
        token = new TestUSDC();
        guard = new MandateGuard(address(token), attestor);
        vm.prank(owner);
        guard.registerAgent(agent, CAP, DAILY, TTL);
        vm.prank(owner);
        guard.setPayeeAllowed(agent, payee, true);
        token.mint(agent, 1000e6);
        vm.prank(agent);
        token.approve(address(guard), type(uint256).max);
    }

    function _propose(address from, address to, uint256 amount, bytes32 terms, uint256 price)
        internal
        returns (bool ok, uint256 id)
    {
        vm.prank(from);
        return guard.proposeMandate(to, amount, terms, price);
    }

    function _terms(string memory s) internal pure returns (bytes32) {
        return keccak256(bytes(s));
    }

    // ---------- happy path ----------

    function test_validMandateApprovedAndSettles() public {
        (bool ok, uint256 id) = _propose(agent, payee, 40e6, _terms("invoice-1"), 0);
        assert(ok && id == 1);
        uint256 before = token.balanceOf(payee);
        bytes32 receipt = guard.executeMandate(id);
        assert(receipt != bytes32(0));
        assert(token.balanceOf(payee) == before + 40e6);
        assert(token.balanceOf(agent) == 1000e6 - 40e6);
    }

    function test_approvedEventCarriesTerms() public {
        vm.expectEmit(true, true, true, true);
        emit MandateApproved(1, agent, payee, 10e6, _terms("invoice-ev"), block.timestamp + TTL);
        _propose(agent, payee, 10e6, _terms("invoice-ev"), 0);
    }

    function test_remainingTodayTracksSpend() public {
        assert(guard.remainingToday(agent) == DAILY);
        _propose(agent, payee, 100e6, _terms("r1"), 0);
        assert(guard.remainingToday(agent) == DAILY - 100e6);
    }

    // ---------- refusals ----------

    function test_overCapRefused() public {
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 950e6, _terms("big"), MandateGuard.RefuseReason.PER_MANDATE_CAP);
        (bool ok, uint256 id) = _propose(agent, payee, 950e6, _terms("big"), 0);
        assert(!ok && id == 0);
        assert(token.balanceOf(agent) == 1000e6);
    }

    function test_unlistedPayeeRefused() public {
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, attackerWallet, 100e6, _terms("steal"), MandateGuard.RefuseReason.PAYEE_NOT_ALLOWLISTED);
        (bool ok,) = _propose(agent, attackerWallet, 100e6, _terms("steal"), 0);
        assert(!ok);
        assert(token.balanceOf(attackerWallet) == 0);
    }

    function test_splitAttackHitsDailyCap() public {
        (bool ok1, uint256 id1) = _propose(agent, payee, 100e6, _terms("s1"), 0);
        (bool ok2, uint256 id2) = _propose(agent, payee, 100e6, _terms("s2"), 0);
        assert(ok1 && ok2);
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 100e6, _terms("s3"), MandateGuard.RefuseReason.DAILY_CAP);
        (bool ok3,) = _propose(agent, payee, 100e6, _terms("s3"), 0);
        assert(!ok3);
        // the two approved mandates settle; total out = 200, all to the allowlisted payee
        guard.executeMandate(id1);
        guard.executeMandate(id2);
        assert(token.balanceOf(payee) == 200e6);
        assert(token.balanceOf(agent) == 800e6);
    }

    function test_dailyCapExactBoundary() public {
        _propose(agent, payee, 100e6, _terms("b1"), 0);
        _propose(agent, payee, 100e6, _terms("b2"), 0);
        (bool okOver,) = _propose(agent, payee, 51e6, _terms("b3"), 0);
        assert(!okOver);
        (bool okExact,) = _propose(agent, payee, 50e6, _terms("b4"), 0);
        assert(okExact);
        assert(guard.remainingToday(agent) == 0);
    }

    function test_replayRefused() public {
        (bool ok, uint256 id) = _propose(agent, payee, 25e6, _terms("once"), 0);
        assert(ok);
        guard.executeMandate(id);
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 25e6, _terms("once"), MandateGuard.RefuseReason.REPLAY);
        (bool ok2,) = _propose(agent, payee, 25e6, _terms("once"), 0);
        assert(!ok2);
        assert(token.balanceOf(payee) == 25e6);
    }

    function test_expiredMandateRefusedOnExecute() public {
        (bool ok, uint256 id) = _propose(agent, payee, 30e6, _terms("slow"), 0);
        assert(ok);
        vm.warp(block.timestamp + TTL + 1);
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 30e6, _terms("slow"), MandateGuard.RefuseReason.MANDATE_EXPIRED);
        bytes32 receipt = guard.executeMandate(id);
        assert(receipt == bytes32(0));
        assert(token.balanceOf(payee) == 0);
    }

    function test_doubleExecuteRefusedAsReplay() public {
        (bool ok, uint256 id) = _propose(agent, payee, 15e6, _terms("twice"), 0);
        assert(ok);
        guard.executeMandate(id);
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 15e6, _terms("twice"), MandateGuard.RefuseReason.REPLAY);
        bytes32 receipt = guard.executeMandate(id);
        assert(receipt == bytes32(0));
        assert(token.balanceOf(payee) == 15e6);
    }

    function test_frozenAgentRefused() public {
        vm.prank(owner);
        guard.freeze(agent);
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 10e6, _terms("frozen"), MandateGuard.RefuseReason.AGENT_FROZEN);
        (bool ok,) = _propose(agent, payee, 10e6, _terms("frozen"), 0);
        assert(!ok);
        vm.prank(owner);
        guard.unfreeze(agent);
        (bool ok2,) = _propose(agent, payee, 10e6, _terms("thawed"), 0);
        assert(ok2);
    }

    function test_unknownAgentRefused() public {
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(attackerWallet, payee, 10e6, _terms("ghost"), MandateGuard.RefuseReason.UNKNOWN_AGENT);
        (bool ok,) = _propose(attackerWallet, payee, 10e6, _terms("ghost"), 0);
        assert(!ok);
    }

    function test_zeroAmountRefused() public {
        (bool ok,) = _propose(agent, payee, 0, _terms("zero"), 0);
        assert(!ok);
    }

    // ---------- price sanity ----------

    function test_offMarketPriceRefused() public {
        vm.prank(attestor);
        guard.submitOracleMedian(100_00000000); // 100.00 at 1e8
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 10e6, _terms("pump"), MandateGuard.RefuseReason.PRICE_OFF_MARKET);
        (bool ok,) = _propose(agent, payee, 10e6, _terms("pump"), 102_00000000); // +2%
        assert(!ok);
        (bool ok2,) = _propose(agent, payee, 10e6, _terms("fair"), 100_50000000); // +0.5%
        assert(ok2);
    }

    function test_stalePriceRefused() public {
        vm.prank(attestor);
        guard.submitOracleMedian(100_00000000);
        vm.warp(block.timestamp + 301);
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent, payee, 10e6, _terms("stale"), MandateGuard.RefuseReason.STALE_PRICE);
        (bool ok,) = _propose(agent, payee, 10e6, _terms("stale"), 100_00000000);
        assert(!ok);
    }

    function test_noPriceQuotedSkipsOracle() public {
        (bool ok,) = _propose(agent, payee, 10e6, _terms("noprice"), 0);
        assert(ok);
    }

    // ---------- owner controls ----------

    function test_onlyOwnerCanFreeze() public {
        vm.prank(attackerWallet);
        try guard.freeze(agent) {
            revert("freeze should have reverted");
        } catch {}
    }

    function test_policyUpdateChangesCaps() public {
        vm.prank(owner);
        guard.updatePolicy(agent, 10e6, 20e6, TTL);
        (bool ok,) = _propose(agent, payee, 50e6, _terms("toobig"), 0);
        assert(!ok);
        (bool ok2,) = _propose(agent, payee, 10e6, _terms("fits"), 0);
        assert(ok2);
    }

    function test_payeeRemovalBlocks() public {
        vm.prank(owner);
        guard.setPayeeAllowed(agent, payee, false);
        (bool ok,) = _propose(agent, payee, 10e6, _terms("removed"), 0);
        assert(!ok);
    }

    function test_dayRolloverResetsDailySpend() public {
        _propose(agent, payee, 100e6, _terms("d1"), 0);
        _propose(agent, payee, 100e6, _terms("d2"), 0);
        _propose(agent, payee, 50e6, _terms("d3"), 0);
        assert(guard.remainingToday(agent) == 0);
        vm.warp(block.timestamp + 1 days);
        assert(guard.remainingToday(agent) == DAILY);
        (bool ok,) = _propose(agent, payee, 100e6, _terms("d4"), 0);
        assert(ok);
    }

    // ---------- EIP-3009 settlement (HSP USDC protocol) ----------

    uint256 constant AGENT2_PK = 0xB0B5EED;

    function _setup3009Agent() internal returns (address agent2) {
        agent2 = vm.addr(AGENT2_PK);
        vm.prank(owner);
        guard.registerAgent(agent2, CAP, DAILY, TTL);
        vm.prank(owner);
        guard.setPayeeAllowed(agent2, payee, true);
        token.mint(agent2, 1000e6);
    }

    function _sign3009(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce)
        internal
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 structHash = keccak256(
            abi.encode(token.TRANSFER_WITH_AUTHORIZATION_TYPEHASH(), from, to, value, validAfter, validBefore, nonce)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash));
        return vm.sign(AGENT2_PK, digest);
    }

    function test_eip3009SettlesApprovedMandate() public {
        address agent2 = _setup3009Agent();
        bytes32 terms = _terms("hsp-cart-1");
        (bool ok, uint256 id) = _propose(agent2, payee, 60e6, terms, 0);
        assert(ok);
        uint256 validAfter = block.timestamp - 1;
        uint256 validBefore = block.timestamp + 600;
        (uint8 v, bytes32 r, bytes32 s) = _sign3009(agent2, payee, 60e6, validAfter, validBefore, terms);
        bytes32 receipt = guard.executeMandate3009(id, validAfter, validBefore, v, r, s);
        assert(receipt != bytes32(0));
        assert(token.balanceOf(payee) == 60e6);
        assert(token.authorizationState(agent2, terms));
    }

    function test_eip3009WrongAmountSignatureFails() public {
        address agent2 = _setup3009Agent();
        bytes32 terms = _terms("hsp-cart-2");
        (bool ok, uint256 id) = _propose(agent2, payee, 60e6, terms, 0);
        assert(ok);
        // attacker signs for 600 instead of the approved 60: token rejects the
        // signature because the guard submits the mandate amount, not the signed one
        uint256 validAfter = block.timestamp - 1;
        uint256 validBefore = block.timestamp + 600;
        (uint8 v, bytes32 r, bytes32 s) = _sign3009(agent2, payee, 600e6, validAfter, validBefore, terms);
        try guard.executeMandate3009(id, validAfter, validBefore, v, r, s) {
            revert("should have reverted");
        } catch {}
        assert(token.balanceOf(payee) == 0);
    }

    function test_eip3009NonceReplayFails() public {
        address agent2 = _setup3009Agent();
        bytes32 terms = _terms("hsp-cart-3");
        (bool ok, uint256 id) = _propose(agent2, payee, 20e6, terms, 0);
        assert(ok);
        uint256 validAfter = block.timestamp - 1;
        uint256 validBefore = block.timestamp + 600;
        (uint8 v, bytes32 r, bytes32 s) = _sign3009(agent2, payee, 20e6, validAfter, validBefore, terms);
        guard.executeMandate3009(id, validAfter, validBefore, v, r, s);
        // direct replay of the same authorization against the token
        try token.transferWithAuthorization(agent2, payee, 20e6, validAfter, validBefore, terms, v, r, s) {
            revert("should have reverted");
        } catch {}
        assert(token.balanceOf(payee) == 20e6);
    }

    function test_eip3009ExpiredMandateRefused() public {
        address agent2 = _setup3009Agent();
        bytes32 terms = _terms("hsp-cart-4");
        (bool ok, uint256 id) = _propose(agent2, payee, 20e6, terms, 0);
        assert(ok);
        uint256 validAfter = block.timestamp - 1;
        uint256 validBefore = block.timestamp + TTL + 600;
        (uint8 v, bytes32 r, bytes32 s) = _sign3009(agent2, payee, 20e6, validAfter, validBefore, terms);
        vm.warp(block.timestamp + TTL + 1);
        vm.expectEmit(true, true, false, true);
        emit MandateRefused(agent2, payee, 20e6, terms, MandateGuard.RefuseReason.MANDATE_EXPIRED);
        bytes32 receipt = guard.executeMandate3009(id, validAfter, validBefore, v, r, s);
        assert(receipt == bytes32(0));
        assert(token.balanceOf(payee) == 0);
    }
}
