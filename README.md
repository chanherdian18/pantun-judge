# Pantun Judge ⚖️

**Pantun Judge** is a GenLayer Intelligent Contract dApp that judges
Indonesian *pantun* — the traditional four-line poem with an a-b-a-b rhyme
scheme (two lines of *sampiran* imagery, two lines of *isi* meaning).

Visitors connect a wallet, submit a pantun, and GenLayer validators score
it for **rhyme**, **structure**, and **meaning** using an LLM under the
Equivalence Principle: the leader proposes scores, every validator
independently re-judges the same pantun, and the result is only accepted
when the independent scores agree within a tolerance. The verdict
(*Pantun Emas*, *Pantun Cakap*, *Pantun Tumbuh*, or *Perlu Diasah*) is
derived deterministically from the accepted score and stored on-chain
together with the judge's reasoning.

- Website: https://chanherdian18.github.io/pantun-judge/
- Network: GenLayer Studio Next (chain ID 61997, test GEN only)
- Contract: `contracts/pantun_judge.py`

## How it works

1. Connect a wallet (OKX / MetaMask) and switch to GenLayer Studio Next.
2. Write a four-line pantun and submit it.
3. The Intelligent Contract asks an LLM to score rhyme, structure, and
   meaning. Validators independently repeat the judgment and compare
   scores (total within ±15, sub-scores within ±20) before accepting.
4. Score, verdict, and reasoning are stored in the contract and shown in
   the "Pantun Terbaru" (latest pantun) list, readable by anyone with no
   wallet and no fee.

## Repository layout

```
index.html                  Static frontend (GitHub Pages, no build step)
styles.css                  Styling
app.js                      genlayer-js client logic (CDN ES module)
config.js                   Contract address + network configuration
contracts/pantun_judge.py   Intelligent Contract (Python)
assets/logo.png             Project logo
```

## Deploying the contract

1. Open GenLayer Studio on the **Studio Next** network.
2. Create a new contract and paste the contents of
   `contracts/pantun_judge.py`.
3. Deploy with no constructor arguments and approve the testnet
   transaction in your wallet.
4. Copy the deployed contract address into `config.js`
   (`contractAddress: "0x..."`) and commit.
5. In Studio, test `submit_pantun` with a sample pantun, then check
   `get_recent` with argument `5`.

## Running the frontend

The frontend is fully static. Serve the folder with any static server, or
enable GitHub Pages (Settings → Pages → Deploy from branch `main`, root
folder). It loads `genlayer-js` 2.2.1 as an ES module from the esm.sh CDN,
reads via the Studio Next RPC (`https://studio-next.genlayer.com/api`),
estimates the write fee deposit with the SDK, and signs through the
visitor's injected wallet provider (`window.ethereum`).

## Contract API

| Method | Type | Description |
| --- | --- | --- |
| `submit_pantun(pantun, author_name)` | write | Judge and store a pantun, returns entry id |
| `get_count()` | view | Total judged pantun |
| `get_entry(entry_id)` | view | One entry as a JSON string |
| `get_recent(limit)` | view | Latest entries (max 20) as a JSON string |

## Notes

- Studio Next is a development preview network; state may reset and all
  GEN involved is test token with no monetary value.
- Submitted pantun are public and stored on-chain. Never submit private
  information, and never enter a seed phrase into any website.

## License

MIT
