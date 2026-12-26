// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @title TokenBank
/// @notice 存入 ERC20 代币：用户先 approve 本合约，再调用 deposit；withdraw 取回
contract TokenBank {
    IERC20 public immutable token;

    mapping(address => uint256) public deposits;
    uint256 public totalDeposits;

    event Deposit(address indexed user, uint256 amount);
    event Withdraw(address indexed user, uint256 amount);

    constructor(address _token) {
        require(_token != address(0), "token is zero");
        token = IERC20(_token);
    }

    function balanceOf(address user) external view returns (uint256) {
        return deposits[user];
    }

    /// @notice 存入 amount 个代币，需要先 approve 本合约
    function deposit(uint256 amount) external {
        require(amount > 0, "amount is zero");
        bool ok = token.transferFrom(msg.sender, address(this), amount);
        require(ok, "transferFrom failed");
        deposits[msg.sender] += amount;
        totalDeposits += amount;
        emit Deposit(msg.sender, amount);
    }

    /// @notice 取回 amount 个代币
    function withdraw(uint256 amount) external {
        require(amount > 0, "amount is zero");
        require(deposits[msg.sender] >= amount, "insufficient balance");
        deposits[msg.sender] -= amount;
        totalDeposits -= amount;
        bool ok = token.transfer(msg.sender, amount);
        require(ok, "transfer failed");
        emit Withdraw(msg.sender, amount);
    }
}
