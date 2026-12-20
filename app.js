// Pantun Judge frontend — talks to the Intelligent Contract via genlayer-js.
// Loaded as an ES module from a CDN so the site works on GitHub Pages
// with no build step.
import { createClient } from "https://esm.sh/genlayer-js@2.2.1";
import { studioDevnet } from "https://esm.sh/genlayer-js@2.2.1/chains";
import { TransactionStatus } from "https://esm.sh/genlayer-js@2.2.1/types";

const cfg = window.PANTUN_CONFIG;
const CONTRACT = (cfg.contractAddress || "").trim();
const configured = /^0x[0-9a-fA-F]{40}$/.test(CONTRACT);

// Studio Next is the browser alias of the Studio devnet preview (chain 61997).
const chain = {
  ...studioDevnet,
  id: cfg.chainId,
  name: cfg.chainName,
  rpcUrls: { default: { http: [cfg.rpcUrl] } },
};

const readClient = createClient({ chain });

const $ = (id) => document.getElementById(id);
const connectBtn = $("connectBtn");
const walletStatus = $("walletStatus");
const submitBtn = $("submitBtn");
const statusEl = $("status");

let account = null;

function setStatus(message, kind = "") {
  statusEl.textContent = message;
  statusEl.className = "status" + (kind ? " " + kind : "");
}

function shortAddress(address) {
  return address.slice(0, 6) + "…" + address.slice(-4);
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function ensureNetwork(provider) {
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: cfg.chainIdHex }],
    });
  } catch (err) {
    if (err && err.code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: cfg.chainIdHex,
            chainName: cfg.chainName,
            nativeCurrency: {
              name: cfg.currencySymbol,
              symbol: cfg.currencySymbol,
              decimals: 18,
            },
            rpcUrls: [cfg.rpcUrl],
            blockExplorerUrls: [cfg.explorerUrl],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

async function connectWallet() {
  const provider = window.ethereum;
  if (!provider) {
    setStatus(
      "Wallet tidak ditemukan. Buka halaman ini dari browser dApp OKX/MetaMask, atau pasang ekstensi wallet.",
      "error"
    );
    return null;
  }
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  if (!accounts || accounts.length === 0) {
    throw new Error("Tidak ada akun wallet yang dipilih.");
  }
  await ensureNetwork(provider);
  account = accounts[0];
  walletStatus.textContent = "Terhubung: " + shortAddress(account);
  connectBtn.textContent = "Wallet Terhubung";
  return account;
}

connectBtn.addEventListener("click", async () => {
  try {
    await connectWallet();
    setStatus("Wallet terhubung di jaringan Studio Next.", "ok");
  } catch (err) {
    setStatus("Gagal menghubungkan wallet: " + (err.message || err), "error");
  }
});

const EXAMPLE =
  "Pergi ke pasar membeli jamu,\n" +
  "Jamu diminum badan pun sehat.\n" +
  "Kalau kamu rindu padaku,\n" +
  "Kirim pantun jangan terlambat.";

$("exampleBtn").addEventListener("click", () => {
  $("pantunInput").value = EXAMPLE;
  updateCharCount();
});

function updateCharCount() {
  $("charCount").textContent = $("pantunInput").value.length + " / 600";
}
$("pantunInput").addEventListener("input", updateCharCount);

function parseMaybeJson(value) {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

async function loadEntries() {
  const box = $("entries");
  if (!configured) {
    $("setupCard").hidden = false;
    box.innerHTML =
      '<p class="muted">Belum ada contract yang dikonfigurasi, jadi belum ada pantun on-chain untuk ditampilkan.</p>';
    $("totalCount").textContent = "";
    return;
  }
  try {
    const [countRaw, recentRaw] = await Promise.all([
      readClient.readContract({
        address: CONTRACT,
        functionName: "get_count",
        args: [],
      }),
      readClient.readContract({
        address: CONTRACT,
        functionName: "get_recent",
        args: [10],
      }),
    ]);
    const total = Number(countRaw);
    $("totalCount").textContent =
      total === 0
        ? "Belum ada pantun yang dinilai. Jadilah yang pertama!"
        : `Total ${total} pantun sudah dinilai on-chain.`;
    const entries = parseMaybeJson(recentRaw) || [];
    if (!entries.length) {
      box.innerHTML = '<p class="muted">Belum ada entri.</p>';
      return;
    }
    box.innerHTML = entries
      .map(
        (e) => `
        <article class="entry">
          <div class="entry-head">
            <strong>#${e.id} · ${escapeHtml(e.verdict)}</strong>
            <span class="entry-score">${e.score}/100</span>
          </div>
          <p class="entry-pantun">${escapeHtml(e.pantun)}</p>
          <p class="entry-reason">${escapeHtml(e.reason)}</p>
          <p class="entry-meta">oleh ${escapeHtml(e.author_name)} (${escapeHtml(
            shortAddress(e.author || "")
          )}) · Rima ${e.rhyme} · Struktur ${e.structure} · Makna ${e.meaning}</p>
        </article>`
      )
      .join("");
  } catch (err) {
    box.innerHTML =
      '<p class="muted">Gagal membaca contract: ' +
      escapeHtml(err.message || String(err)) +
      "</p>";
  }
}

$("refreshBtn").addEventListener("click", loadEntries);

// submit_pantun returns the new entry ID. In the full receipt that return
// value is the leader receipt's result payload ("readable" is the decimal
// ID). Binding the result panel to this ID — and then reading
// get_entry(entryId) — keeps the panel correct even if another pantun is
// accepted between our transaction and the state read. Reading the newest
// entry instead would show that other poem's score beside our tx link.
function entryIdFromReceipt(receipt) {
  const receipts = receipt?.consensus_data?.leader_receipt;
  if (!Array.isArray(receipts)) return null;
  const ordered = [
    ...receipts.filter((item) => item?.mode === "leader"),
    ...receipts.filter((item) => item?.mode !== "leader"),
  ];
  for (const item of ordered) {
    if (item?.result?.status && item.result.status !== "return") continue;
    const readable = item?.result?.payload?.readable;
    if (typeof readable === "string" && /^\d+$/.test(readable.trim())) {
      const id = Number(readable.trim());
      if (Number.isSafeInteger(id) && id > 0) return id;
    }
    if (Number.isSafeInteger(readable) && readable > 0) return readable;
  }
  return null;
}

async function readEntry(entryId) {
  const entry = parseMaybeJson(
    await readClient.readContract({
      address: CONTRACT,
      functionName: "get_entry",
      args: [entryId],
    })
  );
  return entry && typeof entry === "object" && entry.id ? entry : null;
}

// Fallback if a receipt ever omits the return value: scan only entries
// created after the count we read before submitting, and match the exact
// author address, pen name, and pantun text. The match only identifies the
// ID; the displayed result is still read back with get_entry(entryId).
async function findSubmittedEntryId({ countBefore, pantun, authorName }) {
  const countAfter = Number(
    await readClient.readContract({
      address: CONTRACT,
      functionName: "get_count",
      args: [],
    })
  );
  if (!Number.isSafeInteger(countAfter) || countAfter < 1) return null;
  const expectedName = authorName.trim().slice(0, 40) || "Anonim";
  const lowestId =
    Number.isSafeInteger(countBefore) && countBefore >= 0
      ? countBefore + 1
      : Math.max(1, countAfter - 99);
  for (let id = countAfter; id >= lowestId; id -= 1) {
    const entry = await readEntry(id);
    if (
      entry &&
      entry.pantun === pantun &&
      String(entry.author || "").toLowerCase() === account.toLowerCase() &&
      entry.author_name === expectedName
    ) {
      return id;
    }
  }
  return null;
}

async function estimateFees(writeClient, args) {
  // Studio Next charges a fee deposit on writes; estimate it with the SDK.
  try {
    if (typeof writeClient.estimateTransactionFeesForWrite === "function") {
      const estimate = await writeClient.estimateTransactionFeesForWrite({
        account,
        address: CONTRACT,
        functionName: "submit_pantun",
        args,
      });
      return {
        distribution: estimate.distribution,
        messageAllocations: estimate.messageAllocations,
        feeValue: estimate.feeValue,
      };
    }
  } catch (err) {
    console.warn("estimateTransactionFeesForWrite failed, falling back", err);
  }
  const estimate = await writeClient.estimateTransactionFees({
    leaderTimeunitsAllocation: 600n,
    validatorTimeunitsAllocation: 600n,
    totalMessageFees: 0n,
    rotations: [0n],
  });
  return {
    distribution: estimate.distribution,
    feeValue: estimate.feeValue,
  };
}

submitBtn.addEventListener("click", async () => {
  const pantun = $("pantunInput").value.trim();
  const authorName = $("authorName").value.trim();
  const lines = pantun.split("\n").filter((l) => l.trim() !== "");

  if (!configured) {
    setStatus("Contract belum dikonfigurasi di config.js.", "error");
    return;
  }
  if (lines.length < 2 || lines.length > 8) {
    setStatus("Pantun harus 2–8 baris (idealnya 4 baris).", "error");
    return;
  }

  submitBtn.disabled = true;
  $("result").hidden = true;
  try {
    if (!account) {
      setStatus("Menghubungkan wallet…");
      await connectWallet();
      if (!account) return;
    }

    const writeClient = createClient({
      chain,
      account,
      provider: window.ethereum,
    });

    setStatus("Mengestimasi biaya transaksi…");
    const args = [pantun, authorName];
    let fees;
    try {
      fees = await estimateFees(writeClient, args);
    } catch (err) {
      console.warn("Fee estimation failed; sending without preset", err);
    }

    // Snapshot the entry count before submitting so the fallback lookup
    // only considers entries created from this point on.
    let countBefore = null;
    try {
      countBefore = Number(
        await readClient.readContract({
          address: CONTRACT,
          functionName: "get_count",
          args: [],
        })
      );
    } catch (err) {
      console.warn("Could not read entry count before submit", err);
    }

    setStatus("Setujui transaksi di wallet kamu…");
    const txHash = await writeClient.writeContract({
      address: CONTRACT,
      functionName: "submit_pantun",
      args,
      value: 0n,
      ...(fees ? { fees } : {}),
    });

    setStatus(
      "Transaksi terkirim. Validator sedang menilai pantunmu, ini bisa memakan waktu 1–3 menit…"
    );
    const receipt = await readClient.waitForTransactionReceipt({
      hash: txHash,
      status: TransactionStatus.ACCEPTED,
      // Full receipt: carries consensus_data.leader_receipt, whose result
      // payload is submit_pantun's returned entry ID.
      fullTransaction: true,
      retries: 60,
      interval: 5000,
    });

    const execName = receipt && receipt.txExecutionResultName;
    if (execName && execName !== "FINISHED_WITH_RETURN") {
      throw new Error(
        "Eksekusi contract gagal (" + execName + "). Coba kirim lagi."
      );
    }

    // Bind this accepted transaction to its own entry ID (the return value
    // of submit_pantun), then read exactly that entry. Never assume the
    // newest entry is ours: a concurrent submission accepted in between
    // would otherwise be displayed beside this transaction's link.
    let entryId = entryIdFromReceipt(receipt);
    if (!entryId) {
      entryId = await findSubmittedEntryId({
        countBefore,
        pantun,
        authorName,
      });
    }
    if (!entryId) {
      throw new Error(
        "Transaksi diterima, tetapi ID entri pantunmu tidak ditemukan. " +
          "Cek transaksi " +
          shortAddress(txHash) +
          " di explorer, lalu muat ulang daftar pantun."
      );
    }
    const mine = await readEntry(entryId);
    if (!mine || Number(mine.id) !== entryId || mine.pantun !== pantun) {
      throw new Error(
        "Entri #" +
          entryId +
          " tidak cocok dengan pantun yang kamu kirim. " +
          "Cek transaksi " +
          shortAddress(txHash) +
          " di explorer."
      );
    }
    if (mine) {
      $("resultScore").textContent = mine.score;
      $("resultVerdict").textContent = mine.verdict;
      $("resultReason").textContent = mine.reason;
      $("resultRhyme").textContent = mine.rhyme;
      $("resultStructure").textContent = mine.structure;
      $("resultMeaning").textContent = mine.meaning;
      $("resultTx").innerHTML =
        "Entri #" +
        entryId +
        ' · Transaksi: <a href="' +
        cfg.explorerUrl +
        "/tx/" +
        txHash +
        '" target="_blank" rel="noopener">' +
        shortAddress(txHash) +
        "</a>";
      $("result").hidden = false;
    }
    setStatus("Selesai! Pantunmu sudah dinilai dan tercatat on-chain.", "ok");
    await loadEntries();
  } catch (err) {
    console.error(err);
    setStatus("Gagal: " + (err.message || String(err)), "error");
  } finally {
    submitBtn.disabled = false;
  }
});

updateCharCount();
loadEntries();
