import type { Market, Config } from './engine';
export const REPLAY_LABEL = 'RECONSTRUCTION from public incident reporting (YieldBlox, 22 Feb 2026), not live data.';
export const replayMarket: Market = { oraclePrice:1.05, referencePrice:1.05, windowVolume:0.05, windowTrades:1,
  poolBorrowableUsd:11000000, bids:[{price:1.04,amount:2000},{price:1.0,amount:3000},{price:0.8,amount:5000},{price:0.5,amount:10000}] };
export const proposedConfig: Config = { cap:250000, cFactor:0.8, lFactor:0.95, oracleType:'dex-vwap', guardType:'previous-window' };
