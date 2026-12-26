// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {OS3Token} from "../src/OS3Token.sol";
import {TokenBank} from "../src/TokenBank.sol";

/// @notice 部署 OS3Token + TokenBank
/// 用法：PRIVATE_KEY=0x... forge script script/Deploy.s.sol --rpc-url <RPC> --broadcast
contract Deploy is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);

        vm.startBroadcast(pk);
        OS3Token token = new OS3Token(1_000_000e18);
        TokenBank bank = new TokenBank(address(token));
        vm.stopBroadcast();

        console.log("deployer   :", deployer);
        console.log("OS3Token   :", address(token));
        console.log("TokenBank  :", address(bank));
        console.log("deployer OS3 balance:", token.balanceOf(deployer));
    }
}
