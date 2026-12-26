// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {OS3Token} from "../src/OS3Token.sol";
import {TokenBank} from "../src/TokenBank.sol";

contract TokenBankTest is Test {
    OS3Token token;
    TokenBank bank;

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    event Deposit(address indexed user, uint256 amount);
    event Withdraw(address indexed user, uint256 amount);

    function setUp() public {
        token = new OS3Token(1_000_000e18);
        bank = new TokenBank(address(token));
        token.transfer(alice, 1_000e18);
        token.transfer(bob, 1_000e18);
    }

    function test_InitialState() public view {
        assertEq(token.symbol(), "OS3");
        assertEq(token.decimals(), 18);
        assertEq(token.balanceOf(address(bank)), 0);
        assertEq(bank.totalDeposits(), 0);
        assertEq(bank.deposits(alice), 0);
    }

    function test_DepositMovesTokensAndRecordsBalance() public {
        vm.startPrank(alice);
        token.approve(address(bank), 100e18);
        vm.expectEmit(true, false, false, true, address(bank));
        emit Deposit(alice, 100e18);
        bank.deposit(100e18);
        vm.stopPrank();

        assertEq(token.balanceOf(alice), 900e18);
        assertEq(token.balanceOf(address(bank)), 100e18);
        assertEq(bank.deposits(alice), 100e18);
        assertEq(bank.balanceOf(alice), 100e18);
        assertEq(bank.totalDeposits(), 100e18);
        assertEq(token.allowance(alice, address(bank)), 0);
    }

    /// 模拟 EIP-5792 sendCalls 的调用顺序：approve 与 deposit 两条调用在同一个批次中顺序执行
    function test_ApproveAndDepositInSameBatch() public {
        vm.startPrank(bob);
        // call 1: approve
        token.approve(address(bank), 50e18);
        // call 2: deposit（批次中 approve 先生效，所以这里 allowance 已经足够）
        bank.deposit(50e18);
        vm.stopPrank();

        assertEq(bank.deposits(bob), 50e18);
        assertEq(token.balanceOf(bob), 950e18);
    }

    function test_DepositRevertsWithoutApprove() public {
        vm.prank(alice);
        vm.expectRevert("allowance too low");
        bank.deposit(100e18);
    }

    function test_DepositRevertsZeroAmount() public {
        vm.prank(alice);
        vm.expectRevert("amount is zero");
        bank.deposit(0);
    }

    function test_DepositRevertsInsufficientAllowance() public {
        vm.startPrank(alice);
        token.approve(address(bank), 10e18);
        vm.expectRevert("allowance too low");
        bank.deposit(20e18);
        vm.stopPrank();
    }

    function test_Withdraw() public {
        vm.startPrank(alice);
        token.approve(address(bank), 100e18);
        bank.deposit(100e18);

        vm.expectEmit(true, false, false, true, address(bank));
        emit Withdraw(alice, 40e18);
        bank.withdraw(40e18);
        vm.stopPrank();

        assertEq(bank.deposits(alice), 60e18);
        assertEq(bank.totalDeposits(), 60e18);
        assertEq(token.balanceOf(alice), 940e18);
        assertEq(token.balanceOf(address(bank)), 60e18);
    }

    function test_WithdrawRevertsInsufficientBalance() public {
        vm.startPrank(alice);
        token.approve(address(bank), 100e18);
        bank.deposit(100e18);
        vm.expectRevert("insufficient balance");
        bank.withdraw(100e18 + 1);
        vm.stopPrank();
    }

    function test_WithdrawRevertsZeroAmount() public {
        vm.prank(alice);
        vm.expectRevert("amount is zero");
        bank.withdraw(0);
    }

    function testFuzz_DepositWithdraw(uint96 rawAmount) public {
        uint256 amount = bound(uint256(rawAmount), 1, 1_000e18);
        uint256 beforeBal = token.balanceOf(alice);

        vm.startPrank(alice);
        token.approve(address(bank), amount);
        bank.deposit(amount);
        assertEq(token.balanceOf(alice), beforeBal - amount);
        assertEq(bank.deposits(alice), amount);
        bank.withdraw(amount);
        vm.stopPrank();

        assertEq(token.balanceOf(alice), beforeBal);
        assertEq(bank.deposits(alice), 0);
        assertEq(bank.totalDeposits(), 0);
        assertEq(token.balanceOf(address(bank)), 0);
    }
}
