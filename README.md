# TokenBank-5792

基于 viem 的 TokenBank 演示：在 **Sepolia** 上存取 ERC20 代币（OS3），并用 **EIP-5792 批处理（`wallet_sendCalls`，`atomicRequired: true`）** 把 `approve` 和 `deposit` 两条调用合并成一次钱包确认；同时保留“授权 → 存款 → 取款”的传统分步方式做对比。

> 《以太坊账户抽象》一课的实战项目与作业：先在 MetaMask 里把账号切换为 **EIP-7702 智能账户**，再通过本页面用 EIP-5792 一笔交易完成存款。

## 功能

- 连接钱包：MetaMask / Phantom / 其他 EIP-6963 钱包，支持记住上次选择并自动重连
- 账户信息：ERC20 代币余额、TokenBank 存款、当前授权额度（approve 给 TokenBank 的 allowance）
- 新方式 `sendCalls`（EIP-5792 批处理，`atomicRequired: true`）：把 `approve(bank, amount)` + `deposit(amount)` 放进同一个批次，用户只需确认一次
  - 发送后显示**调用批次 ID**，用 `waitForCallsStatus`（底层 `wallet_getCallsStatus`）等待执行完成并刷新余额
  - 钱包不支持 5792 时提示改用传统方式
- 传统方式（分两步独立调用）：1. 授权 → 2. 存款；取款
- 网络：Sepolia（11155111）与本地 Anvil（31337）；网络不在已部署列表时提示一键切换到 Sepolia

## 部署地址

| 网络 | OS3Token | TokenBank |
|---|---|---|
| Sepolia (11155111) | `0x4808aC048cC4181c91f259384BF482CA3aA5566b` | `0x9fCDc04Aa7c162289437609b1887bEe904347858` |
| Anvil Local (31337) | `0x5FbDB2315678afecb367f032d93F642f64180aa3` | `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512` |

Sepolia 部署交易：

- OS3Token 部署：`0xb0287e26067e2d7edb166fd363e1cf602ce1223d0f5b8536a1ceb395e836fab3`
- TokenBank 部署：`0x6125ce7745e28c5f626ba85b5e700cce5bc9846e9c6a3b5e2326a8209ec48795`
- 测试币：部署者 `0xf7786E7e83B1f1436eab3D6512074Ad7Dee6922A` 持有 1,000,000 OS3；`0x8681A6804c0295bbe3ef16D0d0904abAE9D0f063` 另铸 10,000 OS3（tx `0x11ca35977735ab518086aeaf6c7167668bdd93212404b243eaa7f02afae7cd57`）

区块浏览器核对（Sepolia）：

- https://sepolia.etherscan.io/address/0x4808aC048cC4181c91f259384BF482CA3aA5566b
- https://sepolia.etherscan.io/address/0x9fCDc04Aa7c162289437609b1887bEe904347858

## 目录结构

```
TokenBank-5792/
├── contract/                     # Foundry 合约工程
│   ├── src/OS3Token.sol          # 演示用 ERC20（OS3，18 位小数）
│   ├── src/TokenBank.sol         # 存取款银行（deposit / withdraw / deposits）
│   ├── test/TokenBank.t.sol      # 10 项 Foundry 测试
│   ├── script/Deploy.s.sol       # 部署脚本（先 OS3Token，再 TokenBank）
│   └── foundry.toml
└── front/                        # Vite + React + viem 前端
    ├── src/App.tsx               # 页面：账户信息 / sendCalls 批处理 / 传统方式 / 钱包弹窗
    ├── src/sendCalls.ts          # EIP-5792 sendCalls + waitForCallsStatus 封装
    ├── src/abis.ts               # ERC20 与 TokenBank ABI（parseAbi）
    ├── src/config.ts             # 链与合约地址配置
    └── src/styles.css
```

## 合约

- `OS3Token`：name `OS3 Token`，symbol `OS3`，18 位小数；构造时向部署者铸造 1,000,000 OS3；owner 可 `mint` 给测试账号；标准 `approve / transfer / transferFrom / allowance`
- `TokenBank`：
  - `deposit(uint256 amount)`：`transferFrom(msg.sender, address(this), amount)` 把代币转入银行并记账 `deposits[msg.sender]`，发出 `Deposit` 事件
  - `withdraw(uint256 amount)`：校验存款余额后扣账并 `transfer` 回用户，发出 `Withdraw` 事件
  - 只读：`deposits(address)`、`balanceOf(address)`、`totalDeposits()`、`token()`

```bash
cd contract
forge build
forge test -vv
```

测试覆盖：初始状态、存款、未授权存款失败、零金额失败、授权额度不足失败、取款、超额取款失败、零金额取款失败、fuzz 存取款守恒，以及**同一批次内 approve 后紧跟 deposit**（模拟 EIP-5792 批处理的调用顺序）。

部署：

```bash
cd contract
PRIVATE_KEY=0x... forge script script/Deploy.s.sol \
  --rpc-url https://ethereum-sepolia-rpc.publicnode.com --broadcast
```

## 前端

```bash
cd front
npm install
npm run dev     # http://localhost:5173
npm run build   # tsc --noEmit && vite build
```

关键实现 `front/src/sendCalls.ts`：

```ts
const result = await sendCalls(walletClient, {
  account,
  forceAtomic: true, // 对应 EIP-5792 的 atomicRequired: true
  calls: [
    { to: tokenAddress, data: encodeFunctionData({ abi: ERC20_ABI, functionName: 'approve', args: [bankAddress, amount] }) },
    { to: bankAddress, data: encodeFunctionData({ abi: TOKEN_BANK_ABI, functionName: 'deposit', args: [amount] }) },
  ],
});

await waitForCallsStatus(walletClient, { id: result.id }); // wallet_getCallsStatus
```

## 本章作业：MetaMask 切 7702 智能账户 + 5792 一笔交易存款

1. **把 MetaMask 切到 Sepolia**。
2. **切换为 7702 智能账户**：MetaMask → 顶部账户选择器 → 账号旁 `⋯` → Account details → Smart account → 找到 Sepolia → 点切换 → 确认链上授权交易（需要少量 SepoliaETH 作 Gas）。
   - 成功后：区块浏览器地址页的 `Delegated Address` 显示 `MetaMask: EIP-7702 Delegator`，账户 `code` 为 `0xef0100` + Delegator 地址。
   - 想切回普通 EOA：同页面把 Sepolia 的开关关掉（相当于授权地址设为 `address(0)`，需要一次 Gas）。
3. **启动前端**：`cd ~/TokenBank-5792/front && npm run dev`，浏览器打开 http://localhost:5173 ，用持有 OS3 的账号连接（部署者 `0xf7786E…` 有 1,000,000 OS3）。
4. **验证 5792 一笔交易存款**：输入金额（如 `1`）→ 点「一键授权并存款 (sendCalls)」→ MetaMask 只弹一次确认 → 页面显示**调用批次 ID** → 成功后 ERC20 余额减少、TokenBank 存款增加、当前授权额度回到 0。

## 说明

- 本项目聚焦 TokenBank 与 EIP-5792；讲师仓库里的 ERC-7715（`/permit`）页面不在本项目范围内。
- `front/src/config.ts` 内置了 Sepolia 与 Anvil 的部署地址；默认目标链可用 `VITE_CHAIN_ID` 修改。

## 作业验收记录（2026-12-26 · Sepolia 实测）

账号：`0xf7786E7e83B1f1436eab3D6512074Ad7Dee6922A`

### 1. 传统方式（分两步独立调用，作为对照）

| 步骤 | 交易哈希 | 区块 | 说明 |
|---|---|---|---|
| 1. 授权 | `0x72e48f4df690eec5cc2394bc68f241e1f8ea503cac687b34b88ddf07f9dc1836` | 12414453 | `approve(TokenBank, 113 OS3)`，Approval 事件 |
| 2. 存款 | `0x93bff4b87e7cbb6a601e2ef74404ce37db2bb6ba99e918a300954fe6cf70cd4f` | 12414455 | `deposit(113 OS3)`，Deposit 事件 |
| 取款 | `0xb26feb4104751c9d7ab1df3c8676ef704293e6d216bf4d776fbe36ec95778791` | 12414461 | `withdraw(113 OS3)`，Withdraw 事件 |

### 2. 切换 EIP-7702 智能账户

- 升级交易（type 4）：`0xf5c2ce3eca94e1318fbec3f085f81e0fd4f58023299d5d03c0f6d96b451394a2`（区块 12414469）
  - `authorizationList` 项：`chainId = 0xaa36a7`（Sepolia）、`address = 0x63c0c19a282a1b52b07dd5a65b58948a07dae32b`（MetaMask EIP-7702 Delegator）、`nonce = 0x5b`、`yParity / r / s` 签名 —— 与课件 `[chain_id, address, nonce, y_parity, r, s]` 六个字段一一对应
- 升级后账户 `code` = `0xef0100` + `63c0c19a282a1b52b07dd5a65b58948a07dae32b`（23 字节 = 3 字节前缀 + 20 字节地址）
- 期间还有一笔 type 4 交易 `0x9e5739c867c267a58db8b10e6dcb18f0c8bd75235a1cf673c2eee3568af3ccc5`（区块 12414467）：其 `authorizationList.address = 0x000…000`，即清空委托、切回普通 EOA —— 正好对应「切回 EOA 等价于授权 address(0)」；随后被升级交易重新设为智能账户

### 3. EIP-5792 一笔交易完成 approve + deposit

- 前端调用：`sendCalls(walletClient, { forceAtomic: true, calls: [approve, deposit] })`，MetaMask 返回批次 ID `0xb7e16f1f8eff419d8c7d83f6d65d773d`
- 链上交易（type 4）：`0xf5c2ce3eca94e1318fbec3f085f81e0fd4f58023299d5d03c0f6d96b451394a2`（区块 12414469，与升级同一条交易）
  - 同一笔交易的 logs 依次为：`Approval(user, TokenBank, 113 OS3)` → `Transfer(user → TokenBank, 113 OS3)` → `Deposit(user, 113 OS3)`，说明 approve 与 deposit 在一条交易内原子完成
- 前后状态对比：

| 指标 | 操作前 | 操作后 |
|---|---|---|
| ERC20 代币余额 | 1,000,000 OS3 | 999,887 OS3 |
| TokenBank 存款 | 0 OS3 | 113 OS3 |
| 当前授权额度 | 0 OS3 | 0 OS3 |

（当前授权额度在批处理结束后回到 0：approve 给 TokenBank 的额度被 deposit 内的 transferFrom 用尽）
