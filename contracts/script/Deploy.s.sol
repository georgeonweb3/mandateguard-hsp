// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script} from "forge-std/Script.sol";
import {console} from "forge-std/console.sol";
import {MandateGuard} from "../src/MandateGuard.sol";
import {TestUSDC} from "../src/TestUSDC.sol";

/// @notice Deploy MandateGuard.
///         Testnet (chain 133): deploys TestUSDC + two MandateGuard instances
///         (tUSDC guard for the eval/demo; HSP-USDC guard pointing at the real
///         HSP testnet USDC 0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6).
///         Mainnet (chain 177): deploys one MandateGuard against HSP mainnet
///         USDC 0x054ed45810DbBAb8B27668922D110669c9D88D0a. Run only after demo
///         selection, with George-funded HSK gas. See submission runbook.
///         The canonical setup (policies, vaults) lives in agent/src/deploy.mjs;
///         this script is the contract-only path for mainnet.
contract Deploy is Script {
    address constant HSP_USDC_TESTNET = 0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6;
    address constant HSP_USDC_MAINNET = 0x054ed45810DbBAb8B27668922D110669c9D88D0a;

    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(pk);
        vm.startBroadcast(pk);

        if (block.chainid == 133) {
            TestUSDC token = new TestUSDC();
            MandateGuard guardT = new MandateGuard(address(token), deployer);
            MandateGuard guardH = new MandateGuard(HSP_USDC_TESTNET, deployer);
            console.log("TestUSDC", address(token));
            console.log("MandateGuard(tUSDC)", address(guardT));
            console.log("MandateGuard(HSP USDC)", address(guardH));
        } else if (block.chainid == 177) {
            MandateGuard guard = new MandateGuard(HSP_USDC_MAINNET, deployer);
            console.log("MandateGuard(mainnet)", address(guard));
        } else {
            revert("unsupported chain: use 133 (testnet) or 177 (mainnet)");
        }

        vm.stopBroadcast();
    }
}
