import { useState, useEffect, useMemo } from 'react';
import {
  createPublicClient,
  createWalletClient,
  http,
  custom,
  formatEther,
  parseEther,
  type Address,
} from 'viem';
import {
  CONTRACT_ADDRESSES,
  SUPPORTED_CHAINS,
  CHAIN_NAMES,
  SEPOLIA_HEX_CHAIN_ID,
} from './config';
import { ERC20_ABI, TOKEN_BANK_ABI } from './abis';
import { sendApproveAndDepositCalls, waitForBatchStatus } from './sendCalls';

declare global {
  interface Window {
    ethereum?: any;
    phantom?: {
      ethereum?: any;
      solana?: any;
    };
  }
}

interface EIP6963ProviderDetail {
  info: {
    uuid: string;
    name: string;
    icon: string;
    rdns: string;
  };
  provider: any;
}

const short = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`;

export default function App() {
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [activeProvider, setActiveProvider] = useState<any>(null);
  const [activeWalletName, setActiveWalletName] = useState<string>('');
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [injectedProviders, setInjectedProviders] = useState<EIP6963ProviderDetail[]>([]);

  const [copied, setCopied] = useState(false);
  const [amount, setAmount] = useState('');
  const [tokenBalance, setTokenBalance] = useState<bigint>(BigInt(0));
  const [depositBalance, setDepositBalance] = useState<bigint>(BigInt(0));
  const [allowance, setAllowance] = useState<bigint>(BigInt(0));
  const [tokenSymbol, setTokenSymbol] = useState<string>('OS3');
  const [isLoading, setIsLoading] = useState(false);
  const [isBatchLoading, setIsBatchLoading] = useState(false);
  const [callBatchId, setCallBatchId] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [walletClient, setWalletClient] = useState<any>(null);

  const contracts = chainId ? CONTRACT_ADDRESSES[chainId] : undefined;

  // 公共客户端：优先走当前激活钱包的 custom transport，否则走当前链的默认 RPC
  const publicClient = useMemo(() => {
    const chain = (chainId && SUPPORTED_CHAINS[chainId]) || SUPPORTED_CHAINS[11155111];
    if (activeProvider) {
      return createPublicClient({ chain, transport: custom(activeProvider) });
    }
    return createPublicClient({ chain, transport: http() });
  }, [chainId, activeProvider]);

  const getPhantomProvider = () => {
    if (window.phantom?.ethereum) return window.phantom.ethereum;
    if (window.ethereum?.isPhantom) return window.ethereum;
    const providers = window.ethereum?.providers;
    if (Array.isArray(providers)) {
      const p = providers.find((item: any) => item.isPhantom);
      if (p) return p;
    }
    const eip6963Phantom = injectedProviders.find(
      (p) => p.info.rdns === 'app.phantom' || p.info.name.toLowerCase().includes('phantom')
    );
    return eip6963Phantom?.provider ?? null;
  };

  const getMetaMaskProvider = () => {
    const providers = window.ethereum?.providers;
    if (Array.isArray(providers)) {
      const mm = providers.find((item: any) => item.isMetaMask && !item.isPhantom);
      if (mm) return mm;
    }
    if (window.ethereum?.isMetaMask && !window.ethereum?.isPhantom) return window.ethereum;
    const eip6963MM = injectedProviders.find(
      (p) => p.info.rdns === 'io.metamask' || p.info.name.toLowerCase().includes('metamask')
    );
    if (eip6963MM) return eip6963MM.provider;
    if (window.ethereum && !window.ethereum?.isPhantom) return window.ethereum;
    return null;
  };

  const connectWithProvider = async (provider: any, walletName: string, walletTypeKey: string) => {
    try {
      setError('');
      const hexChainId = await provider.request({ method: 'eth_chainId' });
      const currentChainId = parseInt(hexChainId as string, 16);
      setChainId(currentChainId);

      const chain = SUPPORTED_CHAINS[currentChainId] || SUPPORTED_CHAINS[11155111];
      const client = createWalletClient({ chain, transport: custom(provider) });
      setWalletClient(client);

      const [addr] = await client.requestAddresses();
      setAddress(addr);
      setActiveProvider(provider);
      setActiveWalletName(walletName);
      setIsWalletModalOpen(false);
      localStorage.setItem('tokenbank_wallet_type', walletTypeKey);
    } catch (err: any) {
      console.error('连接钱包错误:', err);
      setError(`连接 ${walletName} 失败: ${err?.message || '用户取消或钱包未解锁'}`);
    }
  };

  // EIP-6963 钱包发现 + 自动重连
  useEffect(() => {
    const handleAnnouncement = (event: any) => {
      if (event?.detail) {
        setInjectedProviders((prev) => {
          if (prev.some((p) => p.info.uuid === event.detail.info.uuid)) return prev;
          return [...prev, event.detail];
        });
      }
    };
    window.addEventListener('eip6963:announceProvider', handleAnnouncement as EventListener);
    window.dispatchEvent(new Event('eip6963:requestProvider'));

    const savedType = localStorage.getItem('tokenbank_wallet_type');
    const timer = setTimeout(() => {
      let p: any = null;
      let name = '';
      if (savedType === 'phantom') {
        p = getPhantomProvider();
        name = 'Phantom';
      } else if (savedType === 'metamask') {
        p = getMetaMaskProvider();
        name = 'MetaMask';
      }
      if (p) {
        p.request({ method: 'eth_accounts' })
          .then((accounts: string[]) => {
            if (accounts && accounts.length > 0) {
              void connectWithProvider(p, name, savedType || 'metamask');
            }
          })
          .catch(() => {});
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('eip6963:announceProvider', handleAnnouncement as EventListener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 钱包账号/网络切换监听
  useEffect(() => {
    if (!activeProvider) return;
    const handleAccountsChanged = (accounts: string[]) => {
      setAddress(accounts.length === 0 ? null : (accounts[0] as Address));
    };
    const handleChainChanged = (hexChainId: string) => {
      const newChainId = parseInt(hexChainId, 16);
      setChainId(newChainId);
      const chain = SUPPORTED_CHAINS[newChainId] || SUPPORTED_CHAINS[11155111];
      setWalletClient(createWalletClient({ chain, transport: custom(activeProvider) }));
    };
    activeProvider.on?.('accountsChanged', handleAccountsChanged);
    activeProvider.on?.('chainChanged', handleChainChanged);
    return () => {
      activeProvider.removeListener?.('accountsChanged', handleAccountsChanged);
      activeProvider.removeListener?.('chainChanged', handleChainChanged);
    };
  }, [activeProvider]);

  const handleSelectWallet = (type: 'phantom' | 'metamask' | string, customDetail?: EIP6963ProviderDetail) => {
    if (customDetail) {
      void connectWithProvider(customDetail.provider, customDetail.info.name, customDetail.info.rdns);
      return;
    }
    if (type === 'phantom') {
      const p = getPhantomProvider();
      if (!p) {
        setError('未检测到 Phantom 钱包扩展。请先安装 Phantom 钱包或在浏览器扩展中开启。');
        return;
      }
      void connectWithProvider(p, 'Phantom', 'phantom');
    } else if (type === 'metamask') {
      const p = getMetaMaskProvider();
      if (!p) {
        setError('未检测到 MetaMask 钱包扩展。请先安装 MetaMask 钱包。');
        return;
      }
      void connectWithProvider(p, 'MetaMask', 'metamask');
    }
  };

  const disconnectWallet = () => {
    setAddress(null);
    setActiveProvider(null);
    setActiveWalletName('');
    setTokenBalance(BigInt(0));
    setDepositBalance(BigInt(0));
    setAllowance(BigInt(0));
    setSuccessMsg('');
    setError('');
    setCallBatchId('');
    localStorage.removeItem('tokenbank_wallet_type');
  };

  const copyAddress = () => {
    if (!address) return;
    void navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // 读取余额 / 存款 / 授权额度 / symbol
  const fetchBalances = async (): Promise<void> => {
    if (!address || !chainId) return;
    const c = CONTRACT_ADDRESSES[chainId];
    if (!c) return;
    try {
      const [tokenBal, depositBal, allowanceAmount, symbol] = await Promise.all([
        publicClient.readContract({ address: c.token, abi: ERC20_ABI, functionName: 'balanceOf', args: [address] }),
        publicClient.readContract({ address: c.bank, abi: TOKEN_BANK_ABI, functionName: 'deposits', args: [address] }),
        publicClient.readContract({ address: c.token, abi: ERC20_ABI, functionName: 'allowance', args: [address, c.bank] }),
        publicClient.readContract({ address: c.token, abi: ERC20_ABI, functionName: 'symbol' }).catch(() => null),
      ]);
      setTokenBalance(tokenBal as bigint);
      setDepositBalance(depositBal as bigint);
      setAllowance(allowanceAmount as bigint);
      if (symbol) setTokenSymbol(symbol as string);
    } catch (err: any) {
      console.error('读取余额错误:', err);
      setError(`读取余额失败: ${err?.shortMessage || err?.message || '请检查合约地址与当前网络是否匹配'}`);
    }
  };

  useEffect(() => {
    if (address) void fetchBalances();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, chainId, publicClient]);

  const switchToSepolia = async () => {
    if (!activeProvider) return;
    try {
      await activeProvider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: SEPOLIA_HEX_CHAIN_ID }],
      });
    } catch (err: any) {
      setError(`切换网络失败: ${err?.message || '请在 MetaMask 里手动切换到 Sepolia'}`);
    }
  };

  // 新方式：EIP-5792 sendCalls 封装 approve + deposit（atomicRequired: true）
  const handleSendCallsApproveAndDeposit = async () => {
    if (!walletClient || !address || !amount || !contracts) {
      setError('请先连接钱包并输入有效金额');
      return;
    }
    try {
      setIsBatchLoading(true);
      setError('');
      setSuccessMsg('');
      setCallBatchId('');

      const result = await sendApproveAndDepositCalls({
        walletClient,
        account: address,
        tokenAddress: contracts.token,
        bankAddress: contracts.bank,
        amount: parseEther(amount),
      });

      setCallBatchId(result.id);
      setSuccessMsg(`sendCalls 批量调用已发送 (批次 ID: ${result.id})，等待执行确认...`);

      await waitForBatchStatus(walletClient, result.id);

      setSuccessMsg('批量调用 (Approve + Deposit) 成功完成！');
      await fetchBalances();
    } catch (err: any) {
      console.error('sendCalls 批量调用错误:', err);
      const msg = err?.shortMessage || err?.message || 'sendCalls 批量调用失败';
      if (
        msg.includes('does not support') ||
        msg.includes('wallet_sendCalls') ||
        msg.includes('not supported') ||
        msg.includes('-32601')
      ) {
        setError(
          `当前钱包 (${activeWalletName || '当前插件'}) 暂未支持 EIP-5792 (wallet_sendCalls)。如需体验原子批处理，请使用支持 5792 的智能账户钱包；您也可以直接使用下方的传统分步方式操作。`
        );
      } else {
        setError(`sendCalls 错误: ${msg}`);
      }
    } finally {
      setIsBatchLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!walletClient || !address || !amount || !contracts) return;
    try {
      setIsLoading(true);
      setError('');
      setSuccessMsg('');
      const hash = await walletClient.writeContract({
        account: address,
        address: contracts.token,
        abi: ERC20_ABI,
        functionName: 'approve',
        args: [contracts.bank, parseEther(amount)],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      await fetchBalances();
    } catch (err: any) {
      console.error('授权错误:', err);
      setError(`授权失败: ${err?.shortMessage || err?.message || ''}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeposit = async () => {
    if (!walletClient || !address || !amount || !contracts) return;
    try {
      setIsLoading(true);
      setError('');
      setSuccessMsg('');
      const hash = await walletClient.writeContract({
        account: address,
        address: contracts.bank,
        abi: TOKEN_BANK_ABI,
        functionName: 'deposit',
        args: [parseEther(amount)],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      await fetchBalances();
    } catch (err: any) {
      console.error('存款错误:', err);
      setError(`存款失败: ${err?.shortMessage || err?.message || ''}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleWithdraw = async () => {
    if (!walletClient || !address || !amount || !contracts) return;
    try {
      setIsLoading(true);
      setError('');
      setSuccessMsg('');
      const hash = await walletClient.writeContract({
        account: address,
        address: contracts.bank,
        abi: TOKEN_BANK_ABI,
        functionName: 'withdraw',
        args: [parseEther(amount)],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      await fetchBalances();
    } catch (err: any) {
      console.error('取款错误:', err);
      setError(`取款失败: ${err?.shortMessage || err?.message || ''}`);
    } finally {
      setIsLoading(false);
    }
  };

  let parsedAmount: bigint = BigInt(0);
  try {
    parsedAmount = amount ? parseEther(amount) : BigInt(0);
  } catch {
    parsedAmount = BigInt(0);
  }

  const walletBadge = activeWalletName === 'Phantom' ? '👻 Phantom' : '🦊 MetaMask';

  const Header = () => (
    <header className="header">
      <div className="brand">
        <div className="logo">🏦</div>
        <span className="brand-name">TokenBank</span>
        <span className="brand-chip">EIP-5792</span>
      </div>
      <div className="header-right">
        <div className="chip">
          <span className={`dot ${chainId ? 'dot-on' : ''}`} />
          <span>{chainId ? CHAIN_NAMES[chainId] || `Chain ID: ${chainId}` : '未连接网络'}</span>
        </div>
        {address ? (
          <div className="chip chip-account">
            <span className={`wallet-tag ${activeWalletName === 'Phantom' ? 'tag-phantom' : 'tag-metamask'}`}>
              {walletBadge}
            </span>
            <button className="link-btn" onClick={copyAddress} title="点击复制完整地址">
              {short(address)} <span className="muted">{copied ? '已复制' : '复制'}</span>
            </button>
            <button className="icon-btn" onClick={() => setIsWalletModalOpen(true)} title="切换钱包">🔄</button>
            <button className="icon-btn" onClick={disconnectWallet} title="断开连接">✕</button>
          </div>
        ) : (
          <button className="btn-connect" onClick={() => setIsWalletModalOpen(true)}>连接钱包</button>
        )}
      </div>
    </header>
  );

  const WalletModal = () => {
    if (!isWalletModalOpen) return null;
    const phantomAvailable = !!getPhantomProvider();
    const metaMaskAvailable = !!getMetaMaskProvider();
    return (
      <div className="modal-overlay" onClick={() => setIsWalletModalOpen(false)}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-head">
            <h3>选择连接的钱包</h3>
            <button className="icon-btn" onClick={() => setIsWalletModalOpen(false)}>✕</button>
          </div>
          <button
            className={`wallet-item ${activeWalletName === 'Phantom' ? 'active' : ''}`}
            onClick={() => handleSelectWallet('phantom')}
          >
            <span className="wallet-icon wallet-icon-phantom">👻</span>
            <span className="wallet-info">
              <b>Phantom</b>
              <small>{phantomAvailable ? '已就绪 (支持以太坊 EVM)' : '未检测到，请先安装'}</small>
            </span>
            <span className="wallet-go">连接 ➔</span>
          </button>
          <button
            className={`wallet-item ${activeWalletName === 'MetaMask' ? 'active' : ''}`}
            onClick={() => handleSelectWallet('metamask')}
          >
            <span className="wallet-icon wallet-icon-mm">🦊</span>
            <span className="wallet-info">
              <b>MetaMask</b>
              <small>{metaMaskAvailable ? '已就绪 (支持 7702 / 5792)' : '未检测到，请先安装'}</small>
            </span>
            <span className="wallet-go">连接 ➔</span>
          </button>
          {injectedProviders
            .filter(
              (p) =>
                !p.info.name.toLowerCase().includes('phantom') &&
                !p.info.name.toLowerCase().includes('metamask')
            )
            .map((p) => (
              <button
                key={p.info.uuid}
                className="wallet-item"
                onClick={() => handleSelectWallet(p.info.name, p)}
              >
                <span className="wallet-icon">💼</span>
                <span className="wallet-info"><b>{p.info.name}</b></span>
                <span className="wallet-go">连接 ➔</span>
              </button>
            ))}
          <p className="modal-foot">支持 EIP-6963 多钱包并行共存</p>
        </div>
      </div>
    );
  };

  if (!address) {
    return (
      <div className="connect-page">
        <Header />
        <div className="connect-card">
          <div className="connect-icon">🏦</div>
          <h2>请连接钱包</h2>
          <p>支持使用 <b>Phantom</b> 或 <b>MetaMask</b> 连接以查看代币余额并进行存款/取款</p>
          <div className="connect-btns">
            <button className="btn-phantom" onClick={() => handleSelectWallet('phantom')}>👻 Phantom</button>
            <button className="btn-metamask" onClick={() => handleSelectWallet('metamask')}>🦊 MetaMask</button>
          </div>
          <button className="link-btn more" onClick={() => setIsWalletModalOpen(true)}>更多连接选项 / 钱包检测 ➔</button>
          {error && <div className="alert-error">{error}</div>}
        </div>
        <WalletModal />
      </div>
    );
  }

  return (
    <div className="page">
      <Header />

      <main className="main">
        {!contracts && (
          <div className="chain-banner">
            <span>当前网络（{chainId ? CHAIN_NAMES[chainId] || chainId : '未知'}）未部署 TokenBank 合约，请切换到 Sepolia</span>
            <button className="btn-switch" onClick={() => void switchToSepolia()}>切换到 Sepolia</button>
          </div>
        )}

        <section className="card">
          <div className="card-head">
            <h2>账户信息</h2>
            <span className={`wallet-tag ${activeWalletName === 'Phantom' ? 'tag-phantom' : 'tag-metamask'}`}>
              {activeWalletName === 'Phantom' ? '👻 Phantom EVM' : '🦊 MetaMask'}
            </span>
          </div>
          <div className="rows">
            <p><span>ERC20 代币余额:</span><b>{formatEther(tokenBalance)} {tokenSymbol}</b></p>
            <p><span>TokenBank 存款:</span><b>{formatEther(depositBalance)} {tokenSymbol}</b></p>
            <p><span>当前授权额度:</span><b>{formatEther(allowance)} {tokenSymbol}</b></p>
          </div>
        </section>

        <section className="card">
          <h2>操作</h2>
          <label className="amount-label">金额 ({tokenSymbol})</label>
          <input
            className="amount-input"
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="输入金额"
          />

          {/* 新方式：sendCalls 批处理 */}
          <div className="batch-box">
            <div className="batch-head">
              <span className="batch-title">✨ 新方式: sendCalls</span>
              <span className="batch-badge">EIP-5792 批处理 (atomicRequired: true)</span>
            </div>
            <p className="batch-desc">
              封装 <code>approve</code> 和 <code>deposit</code> 两个调用在同一个批次中提交，用户仅需确认一次即可完成授权与存入。
            </p>
            <button
              className="btn-batch"
              onClick={() => void handleSendCallsApproveAndDeposit()}
              disabled={isLoading || isBatchLoading || !amount || !contracts}
            >
              {isBatchLoading ? 'sendCalls 批量执行中...' : '一键授权并存款 (sendCalls)'}
            </button>
          </div>

          {/* 传统方式 */}
          <div className="trad">
            <p className="trad-label">传统方式 (分两步独立调用):</p>
            <div className="btn-row">
              <button
                className="btn btn-approve"
                onClick={() => void handleApprove()}
                disabled={isLoading || isBatchLoading || !amount || !contracts}
              >
                {isLoading ? '处理中...' : '1. 授权'}
              </button>
              <button
                className="btn btn-deposit"
                onClick={() => void handleDeposit()}
                disabled={isLoading || isBatchLoading || !amount || !contracts || parsedAmount > allowance}
              >
                {isLoading ? '处理中...' : '2. 存款'}
              </button>
              <button
                className="btn btn-withdraw"
                onClick={() => void handleWithdraw()}
                disabled={isLoading || isBatchLoading || !amount || !contracts}
              >
                {isLoading ? '处理中...' : '取款'}
              </button>
            </div>
          </div>
        </section>

        {callBatchId && (
          <div className="batch-id">
            <b>调用批次 ID：</b>{callBatchId}
          </div>
        )}
        {successMsg && <div className="alert-success">{successMsg}</div>}
        {error && <div className="alert-error">{error}</div>}

        {contracts && (
          <p className="contracts-note">
            OS3: {short(contracts.token)} ｜ TokenBank: {short(contracts.bank)}
          </p>
        )}
      </main>

      <WalletModal />
    </div>
  );
}
