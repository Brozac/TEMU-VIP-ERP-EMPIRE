"use client";

import { useState, useRef, useEffect } from 'react';

interface EngineStatus {
  isInitialized: boolean;
  isPaused: boolean;
  autoJitEnabled: boolean;
  autoPurgeEnabled: boolean;
  isBusy: boolean;
  currentTask: string | null;
  lastRun: Record<string, string>;
  recentLogs: string[];
}

export default function CommandCenter({ activeStore = 'B' }: { activeStore: string }) {
  const [logs, setLogs] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [currentTask, setCurrentTask] = useState<string>('');
  const [scoutUrl, setScoutUrl] = useState('');
  const [isPurgeReady, setIsPurgeReady] = useState(false);
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  
  const terminalEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const fetchEngineStatus = async () => {
    try {
      const res = await fetch('/api/engine-status');
      if (res.ok) {
        const data = await res.json();
        setEngineStatus(data);
      }
    } catch {}
  };

  useEffect(() => {
    fetchEngineStatus();
    const interval = setInterval(fetchEngineStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  const toggleAutonomousPause = async () => {
    if (!engineStatus) return;
    try {
      const res = await fetch('/api/engine-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPaused: !engineStatus.isPaused }),
      });
      if (res.ok) {
        const updated = await res.json();
        setEngineStatus(updated);
      }
    } catch {}
  };

  const readStream = async (primaryUrl: string, fallbackUrl?: string) => {
    setIsRunning(true);
    abortControllerRef.current = new AbortController();

    try {
      let response = await fetch(primaryUrl, { 
        signal: abortControllerRef.current.signal 
      });

      if (!response.ok && response.status === 404 && fallbackUrl) {
        response = await fetch(fallbackUrl, { 
          signal: abortControllerRef.current.signal 
        });
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to reach script runner.`);
      }

      if (!response.body) throw new Error("No readable stream received.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(l => l.trim().length > 0);
        
        if (lines.length > 0) {
          setLogs(prev => [...prev, ...lines]);
        }
      }
      return true;

    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        setLogs(prev => [...prev, '\n🛑 [TERMINATED]: Process terminated cleanly by commander.']);
      } else {
        setLogs(prev => [...prev, `\n❌ [ERROR]: ${error instanceof Error ? error.message : String(error)}`]);
      }
      return false;
    } finally {
      setIsRunning(false);
      setCurrentTask('');
      abortControllerRef.current = null;
    }
  };
  const killCurrentProcess = () => {
    if (abortControllerRef.current) {
      setLogs(prev => [...prev, '⚠️ Aborting process and running taskkill...']);
      abortControllerRef.current.abort();
    }
  };

  const launchScout = () => {
    if (!scoutUrl || isRunning) return;
    setCurrentTask('1688 Scout');
    setLogs([`🕵️ [SCOUT ACTIVE] Initializing 1688 crawler...`]);
    readStream(`/api/scout?url=${encodeURIComponent(scoutUrl)}`).then(() => setScoutUrl(''));
  };

  const ignitePipeline = () => {
    if (isRunning) return;
    setCurrentTask(`Master Pipeline (${activeStore})`);
    setLogs([
      `══════════════════════════════════════════════════════════`,
      `🚀 IGNITING PIPELINE FOR STORE [${activeStore}]`,
      `🎯 MODE: ${activeStore === 'B' ? 'VIP (3.0x)' : 'RADAR (1.8x)'}`,
      `══════════════════════════════════════════════════════════`
    ]);
    readStream(`/api/run-master?store=${activeStore}`, `/api/ignite?store=${activeStore}`);
  };

  const runHarvest = (mode: string = 'HYBRID') => {
    if (isRunning) return;
    setCurrentTask(`Harvest (${mode})`);
    setLogs([`🌙 [HARVEST] Fetching live Temu sales for Store [${activeStore}]...`]);
    readStream(`/api/night-harvest?store=${activeStore}&mode=${mode}`, `/api/harvest?store=${activeStore}&mode=${mode}`);
  };

  const runPurge = async (execute: boolean) => {
    if (isRunning) return;
    if (!execute) setIsPurgeReady(false);
    
    setCurrentTask(`Junk Purge (${execute ? 'LIVE' : 'Dry-Run'})`);
    setLogs([
      execute 
        ? `🔴 [LIVE PURGE] Purging defective items in Store [${activeStore}]...` 
        : `🟡 [DRY-RUN] Scanning catalog for junk titles in Store [${activeStore}]...`
    ]);

    const success = await readStream(`/api/emergency-purge?execute=${execute}&store=${activeStore}`, `/api/purge?execute=${execute}&store=${activeStore}`);
    if (!execute && success) setIsPurgeReady(true);
  };

  const runUtility = (action: 'reprocess' | 'spy' | 'csv-sync') => {
    if (isRunning) return;
    
    if (action === 'reprocess') {
      setCurrentTask('Auto-Reprocessor');
      setLogs([`💉 [REPROCESSOR] Scanning database for products without description... Sending to AI...`]);
    } else if (action === 'spy') {
      setCurrentTask('Spy Bot');
      setLogs([`🕵️ [SPY BOT] Scraping Temu market prices & analyzing competition...`]);
    } else if (action === 'csv-sync') {
      setCurrentTask('CSV Sales Sync');
      setLogs([`📂 [CSV SYNC] Ingesting offline sales export (temu_raw_export_${activeStore}.csv)...`]);
    }

    readStream(`/api/utilities?action=${action}&store=${activeStore}`);
  };

  return (
    <div className="mb-8 bg-white p-6 rounded-2xl shadow-sm border border-gray-200">

      {/* 🤖 0. شريط مراقبة محرك الأتمتة الشامل (Zero-Touch Autonomous Daemon) */}
      <div className="mb-4 p-3.5 rounded-xl bg-gray-950 text-white border border-gray-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="relative flex h-3 w-3">
            {engineStatus && !engineStatus.isPaused ? (
              <>
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
              </>
            ) : (
              <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
            )}
          </span>
          <div>
            <div className="text-xs font-extrabold tracking-wide flex items-center gap-2">
              <span>🤖 ZERO-TOUCH AUTONOMOUS ENGINE</span>
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                engineStatus?.isPaused 
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' 
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              }`}>
                {engineStatus?.isPaused ? 'PAUSED' : '24/7 ACTIVE'}
              </span>
            </div>
            <div className="text-[11px] text-gray-400 mt-0.5 font-mono">
              {engineStatus?.isBusy 
                ? `⚡ Running Now: ${engineStatus.currentTask}` 
                : `🕒 Auto-Schedule: JIT ${engineStatus?.autoJitEnabled ? 'ON' : 'OFF'} (30m) • Temu Sync (15m) • Store B/A Pipeline (6h) • Weekly Cleanup: ${engineStatus?.autoPurgeEnabled ? 'LIVE DELETE' : 'DRY RUN'}`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {engineStatus && engineStatus.recentLogs.length > 0 && (
            <button
              onClick={() => setLogs(prev => [...prev, ...engineStatus.recentLogs.slice(0, 15).reverse()])}
              className="bg-gray-800 hover:bg-gray-700 text-gray-200 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              📜 View Auto-Logs
            </button>
          )}
          <button
            onClick={toggleAutonomousPause}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engineStatus?.isPaused
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-gray-800 hover:bg-rose-600 text-gray-200 hover:text-white'
            }`}
          >
            {engineStatus?.isPaused ? '▶️ Resume Auto-Pilot' : '⏸️ Pause Auto-Pilot'}
          </button>
        </div>
      </div>
      {/* 🎯 1. شريط إدخال رابط 1688 */}
      <div className="mb-4 bg-gray-50/80 p-3.5 rounded-xl border border-gray-200 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">🔗</span>
          <input 
            type="text" 
            placeholder="Paste 1688 category or offer URL (https://1688.com...)..." 
            value={scoutUrl}
            onChange={(e) => setScoutUrl(e.target.value)} 
            disabled={isRunning}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none text-sm text-gray-800 bg-white disabled:opacity-50 transition-all font-mono"
          />
        </div>
        <button 
          onClick={launchScout} 
          disabled={isRunning || !scoutUrl.trim()} 
          className="bg-gray-900 hover:bg-black text-white px-6 py-2.5 rounded-xl font-bold text-sm shadow-sm transition-all disabled:opacity-40 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <span>🕵️</span> Run 1688 Scout
        </button>
      </div>

      {/* 🛠️ 2. قسم الأسلحة الجانبية (Special Ops Toolbar) */}
      <div className="mb-4 p-3 bg-linear-to-r from-gray-50 to-indigo-50/30 rounded-xl border border-dashed border-indigo-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
            <span>🛠️</span> Tactical Arsenal:
          </span>
          <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-md">
            Special Ops
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => runUtility('reprocess')}
            disabled={isRunning}
            className="bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 hover:border-indigo-300 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            title="Repairs products with missing descriptions using AI"
          >
            <span>💉</span> Fix Empty Descs (AI)
          </button>

          <button
            onClick={() => runUtility('spy')}
            disabled={isRunning}
            className="bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 hover:border-indigo-300 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            title="Monitors competitor prices on Temu"
          >
            <span>👁️</span> Temu Spy Bot
          </button>

          <button
            onClick={() => runUtility('csv-sync')}
            disabled={isRunning}
            className="bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 hover:border-emerald-300 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            title="Import offline sales CSV if API is throttled"
          >
            <span>📂</span> Offline CSV Sales Sync
          </button>
        </div>
      </div>

      {/* 🚀 3. خط الإنتاج والمايسترو */}
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button 
            onClick={() => runHarvest('HYBRID')} 
            disabled={isRunning} 
            className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <span>🌙</span> Sync Sales (Harvest)
          </button>

          <button 
            onClick={() => runPurge(false)} 
            disabled={isRunning} 
            className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <span>🧹</span> Analyze Junk (Dry-Run)
          </button>

          {isPurgeReady && (
            <button 
              onClick={() => runPurge(true)} 
              disabled={isRunning} 
              className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-xs font-black shadow-md shadow-rose-600/30 transition-all disabled:opacity-40 animate-pulse flex items-center gap-1.5 cursor-pointer"
            >
              <span>🔴</span> CONFIRM PURGE
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {isRunning ? (
            <button 
              onClick={killCurrentProcess}
              className="bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 rounded-xl font-black text-sm shadow-md transition-all flex items-center gap-2 cursor-pointer animate-pulse"
            >
              <span>🛑</span> STOP EXECUTION
            </button>
          ) : (
            <button 
              onClick={ignitePipeline} 
              className={`px-7 py-2.5 rounded-xl text-white font-extrabold text-sm shadow-md transition-all flex items-center gap-2 cursor-pointer ${
                activeStore === 'B' 
                  ? 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/30' 
                  : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30'
              }`}
            >
              <span>🚀</span> Ignite Store {activeStore} ({activeStore === 'B' ? 'VIP' : 'Radar'})
            </button>
          )}
        </div>
      </div>

      {/* 💻 4. التيرمينال الحي (Terminal Emulator) */}
      <div className="bg-gray-950 rounded-2xl border border-gray-800 p-4 font-mono text-xs shadow-2xl flex flex-col">
        <div className="flex justify-between items-center pb-2 mb-2 border-b border-gray-800/80 text-gray-400">
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
            </div>
            <span className="text-[11px] font-bold text-gray-300 ml-2">
              ERP Live Terminal {currentTask && <span className="text-indigo-400 font-bold">[{currentTask}]</span>}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {isRunning ? (
              <span className="flex items-center gap-1.5 text-emerald-400 font-bold text-[10px]">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                LIVE STREAMING
              </span>
            ) : (
              <span className="text-[10px] text-gray-500 font-semibold">STANDBY</span>
            )}
            {logs.length > 0 && (
              <button 
                onClick={() => setLogs([])}
                className="text-[10px] font-semibold text-gray-400 hover:text-white bg-gray-900 px-2 py-0.5 rounded border border-gray-800 hover:border-gray-700 transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="h-64 overflow-y-auto space-y-1 text-emerald-400 pr-2 scrollbar-thin scrollbar-thumb-gray-800">
          {logs.length === 0 ? (
            <div className="h-full flex items-center justify-center text-gray-600 italic select-none">
              Terminal idle. Launch a pipeline, scout, or special ops utility to start live execution...
            </div>
          ) : (
            logs.map((log, idx) => {
              const isError = log.includes('[ERROR]') || log.includes('❌') || log.includes('failed');
              const isSuccess = log.includes('✅') || log.includes('SUCCESS') || log.includes('COMPLETE');
              const isWarn = log.includes('⚠️') || log.includes('WARN');

              return (
                <div 
                  key={idx} 
                  className={`leading-relaxed break-all ${
                    isError ? 'text-rose-400 font-semibold' : 
                    isSuccess ? 'text-emerald-300 font-semibold' : 
                    isWarn ? 'text-amber-300' : 'text-gray-300'
                  }`}
                >
                  {log}
                </div>
              );
            })
          )}
          <div ref={terminalEndRef} />
        </div>
      </div>
    </div>
  );
}
