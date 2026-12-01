/* MATRIXLAB V3.0 — perkalian sampai 1000 × 1000; RREF, invers, det, LU sampai 100 × 100 */

const MAX_DIM = 1000;     // batas operasi besar (tambah, kurang, kali, transpos)
const MAX_EDIT = 100;     // batas ukuran yang bisa diedit sel per sel
const MAX_SOLVE = 100;    // batas operasi eliminasi (RREF, invers, det, LU)
const PREVIEW = 10;       // jumlah baris/kolom yang ditampilkan di tabel
const STEP_CELLS = 64;    // langkah hanya dicatat untuk matriks kecil
const STEP_LIMIT = 150;
const EPS = 1e-10;
const LARGE = new Set(["add", "sub", "mul", "mulBA", "trA", "trB"]);

const $ = id => document.getElementById(id);
const zeros = (r, c) => Array.from({ length: r }, () => new Float64Array(c));
const clone = M => M.map(r => Float64Array.from(r));

const store = { A: zeros(2, 2), B: zeros(2, 2) };
let steps = [], skipped = 0;

/* ---------- Format ---------- */
function fmt(x) {
    if (Math.abs(x) < EPS) return "0";
    return String(parseFloat(x.toFixed(4)));
}
function scalar(x) {
    if (Math.abs(x) < EPS) return "0";
    return (Math.abs(x) >= 1e9 || Math.abs(x) < 1e-4) ? x.toExponential(6) : fmt(x);
}
function table(M, lim = Infinity) {
    const r = M.length, c = M[0].length;
    const pr = Math.min(r, lim), pc = Math.min(c, lim);
    let h = '<div class="tscroll"><table class="mt">';
    for (let i = 0; i < pr; i++) {
        h += "<tr>";
        for (let j = 0; j < pc; j++) h += `<td>${fmt(M[i][j])}</td>`;
        if (pc < c) h += "<td>…</td>";
        h += "</tr>";
    }
    if (pr < r) h += `<tr><td colspan="${pc + (pc < c ? 1 : 0)}">⋮ ukuran penuh ${r} × ${c}</td></tr>`;
    return h + "</table></div>";
}

/* ---------- Tampilan hasil penuh ---------- */
const FULL_LIMIT = 100;   // sampai ukuran ini hasil ditampilkan sebagai tabel biasa
const ROW_H = 30, COL_W = 100, VIEW_H = 520;
let lastResults = [];

function viewer(M, id) {
    const r = M.length, c = M[0].length;
    if (r <= FULL_LIMIT && c <= FULL_LIMIT) return table(M);
    const h = Math.min(VIEW_H, r * ROW_H + 20);
    return `<p class="vinfo">Ukuran penuh ${r} × ${c}. Geser (scroll) untuk melihat semua nilai, atau unduh sebagai CSV.</p>` +
        `<div class="vwrap" data-vid="${id}" style="height:${h}px"><div class="vspacer" style="width:${c * COL_W}px;height:${r * ROW_H}px"></div><table class="mt vtable"></table></div>`;
}

function mountViewer(el, M) {
    const r = M.length, c = M[0].length, tb = el.querySelector("table");
    let queued = false;
    const draw = () => {
        queued = false;
        const r0 = Math.max(0, Math.floor(el.scrollTop / ROW_H) - 2);
        const r1 = Math.min(r, Math.ceil((el.scrollTop + el.clientHeight) / ROW_H) + 2);
        const c0 = Math.max(0, Math.floor(el.scrollLeft / COL_W) - 2);
        const c1 = Math.min(c, Math.ceil((el.scrollLeft + el.clientWidth) / COL_W) + 2);
        let h = "";
        for (let i = r0; i < r1; i++) {
            h += "<tr>";
            for (let j = c0; j < c1; j++) h += `<td>${fmt(M[i][j])}</td>`;
            h += "</tr>";
        }
        tb.innerHTML = h;
        tb.style.width = (c1 - c0) * COL_W + "px";
        tb.style.transform = `translate(${c0 * COL_W}px,${r0 * ROW_H}px)`;
    };
    el.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(draw); } });
    draw();
}

function downloadCSV(M, name) {
    const lines = [];
    for (let i = 0; i < M.length; i++) lines.push(Array.prototype.join.call(M[i], ","));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Input matriks ---------- */
function clampDim(el) {
    let v = Math.round(+el.value) || 1;
    v = Math.min(MAX_DIM, Math.max(1, v));
    el.value = v;
    return v;
}

function render(n) {
    const M = store[n], r = M.length, c = M[0].length, box = $("grid" + n);
    $("dim" + n).textContent = r + " × " + c;
    if (r <= MAX_EDIT && c <= MAX_EDIT) {
        box.className = "mgrid";
        box.style.gridTemplateColumns = `repeat(${c}, 58px)`;
        box.innerHTML = "";
        const frag = document.createDocumentFragment();
        for (let i = 0; i < r; i++) {
            for (let j = 0; j < c; j++) {
                const inp = document.createElement("input");
                inp.value = String(M[i][j]);
                inp.inputMode = "decimal";
                inp.dataset.i = i;
                inp.dataset.j = j;
                inp.setAttribute("aria-label", `${n}[${i + 1},${j + 1}]`);
                frag.appendChild(inp);
            }
        }
        box.appendChild(frag);
    } else {
        box.className = "mbig";
        box.style.gridTemplateColumns = "";
        box.innerHTML = `<p>Matriks lebih dari ${MAX_EDIT} × ${MAX_EDIT}: menampilkan pratinjau ${Math.min(r, 8)} × ${Math.min(c, 8)}. Isi dengan Acak atau Identitas.</p>` + table(M, 8);
    }
}

function resize(n) {
    const r = clampDim($(n + "r")), c = clampDim($(n + "c"));
    const old = store[n], M = zeros(r, c);
    for (let i = 0; i < Math.min(r, old.length); i++)
        for (let j = 0; j < Math.min(c, old[0].length); j++) M[i][j] = old[i][j];
    store[n] = M;
    render(n);
}

function setMatrix(n, rows) {
    store[n] = rows.map(r => Float64Array.from(r));
    $(n + "r").value = rows.length;
    $(n + "c").value = rows[0].length;
    render(n);
}

function fill(n, kind) {
    const M = store[n];
    for (let i = 0; i < M.length; i++)
        for (let j = 0; j < M[0].length; j++)
            M[i][j] = kind === "rand" ? Math.floor(Math.random() * 19) - 9
                    : kind === "id" ? (i === j ? 1 : 0) : 0;
    render(n);
}

/* ---------- Operasi dasar ---------- */
function mul(X, Y) {
    const n = X.length, k = Y.length, m = Y[0].length, R = zeros(n, m);
    for (let i = 0; i < n; i++) {
        const Ri = R[i], Xi = X[i];
        for (let p = 0; p < k; p++) {
            const x = Xi[p];
            if (x === 0) continue;
            const Yp = Y[p];
            for (let j = 0; j < m; j++) Ri[j] += x * Yp[j];
        }
    }
    return R;
}

function addSub(X, Y, sign) {
    const R = zeros(X.length, X[0].length);
    for (let i = 0; i < X.length; i++)
        for (let j = 0; j < X[0].length; j++) R[i][j] = X[i][j] + sign * Y[i][j];
    return R;
}

function transpose(X) {
    const R = zeros(X[0].length, X.length);
    for (let i = 0; i < X.length; i++)
        for (let j = 0; j < X[0].length; j++) R[j][i] = X[i][j];
    return R;
}

/* ---------- Eliminasi Gauss-Jordan ---------- */
/* aug = jumlah kolom paling kanan yang hanya ikut dioperasikan (matriks augmented) */
function rref(M, log, aug = 0) {
    const R = clone(M), n = R.length, m = R[0].length, cols = m - aug;
    let r = 0, det = 1;
    const pivots = [];
    const note = t => {
        if (!log) return;
        if (steps.length >= STEP_LIMIT || n * m > STEP_CELLS) { skipped++; return; }
        steps.push([t, table(R)]);
    };
    note("Matriks awal");
    for (let c = 0; c < cols && r < n; c++) {
        let p = r;
        for (let i = r + 1; i < n; i++) if (Math.abs(R[i][c]) > Math.abs(R[p][c])) p = i;
        if (Math.abs(R[p][c]) < EPS) continue;
        if (p !== r) {
            [R[p], R[r]] = [R[r], R[p]];
            det = -det;
            note(`Tukar baris R${r + 1} ↔ R${p + 1}`);
        }
        const d = R[r][c];
        det *= d;
        if (Math.abs(d - 1) > EPS) {
            for (let j = 0; j < m; j++) R[r][j] /= d;
            note(`R${r + 1} ← R${r + 1} / ${fmt(d)}`);
        }
        for (let i = 0; i < n; i++) {
            if (i === r) continue;
            const f = R[i][c];
            if (Math.abs(f) < EPS) continue;
            for (let j = 0; j < m; j++) R[i][j] -= f * R[r][j];
            R[i][c] = 0;
            note(`R${i + 1} ← R${i + 1} − (${fmt(f)}) × R${r + 1}`);
        }
        pivots.push(c);
        r++;
    }
    return { R, rank: r, pivots, det: r === n && n === cols ? det : 0 };
}

/* ---------- Dekomposisi LU: PA = LU ---------- */
function luDecomp(A) {
    const n = A.length, U = clone(A), L = zeros(n, n), P = zeros(n, n);
    const perm = Array.from({ length: n }, (_, i) => i);
    for (let k = 0; k < n; k++) {
        let p = k;
        for (let i = k + 1; i < n; i++) if (Math.abs(U[i][k]) > Math.abs(U[p][k])) p = i;
        if (Math.abs(U[p][k]) < EPS) throw new Error("Matriks singular: dekomposisi LU tidak dapat dibentuk.");
        if (p !== k) {
            [U[p], U[k]] = [U[k], U[p]];
            [L[p], L[k]] = [L[k], L[p]];
            [perm[p], perm[k]] = [perm[k], perm[p]];
        }
        for (let i = k + 1; i < n; i++) {
            const f = U[i][k] / U[k][k];
            L[i][k] = f;
            for (let j = k; j < n; j++) U[i][j] -= f * U[k][j];
            U[i][k] = 0;
        }
    }
    for (let i = 0; i < n; i++) { L[i][i] = 1; P[i][perm[i]] = 1; }
    return { P, L, U };
}

/* ---------- Jalankan operasi ---------- */
function needSquare(M, nama) {
    if (M.length !== M[0].length) throw new Error(`Matriks ${nama} harus persegi (baris = kolom).`);
}

function compute(op) {
    const A = store.A, B = store.B;
    const dimA = `${A.length} × ${A[0].length}`, dimB = `${B.length} × ${B[0].length}`;
    steps = []; skipped = 0;

    if (!LARGE.has(op)) {
        const nm = op.endsWith("B") ? "B" : "A", m = store[nm];
        if (m.length > MAX_SOLVE || m[0].length > MAX_SOLVE)
            throw new Error(`Operasi ini dibatasi sampai ${MAX_SOLVE} × ${MAX_SOLVE}. Matriks ${nm} berukuran ${m.length} × ${m[0].length}.`);
    }

    switch (op) {
        case "add":
        case "sub":
            if (A.length !== B.length || A[0].length !== B[0].length)
                throw new Error(`Ukuran harus sama. A = ${dimA}, B = ${dimB}.`);
            return [{ t: op === "add" ? "A + B" : "A − B", M: addSub(A, B, op === "add" ? 1 : -1) }];
        case "mul":
            if (A[0].length !== B.length)
                throw new Error(`Kolom A harus sama dengan baris B. A = ${dimA}, B = ${dimB}.`);
            return [{ t: `A × B (${A.length} × ${B[0].length})`, M: mul(A, B) }];
        case "mulBA":
            if (B[0].length !== A.length)
                throw new Error(`Kolom B harus sama dengan baris A. B = ${dimB}, A = ${dimA}.`);
            return [{ t: `B × A (${B.length} × ${A[0].length})`, M: mul(B, A) }];
        case "trA": return [{ t: "Aᵀ", M: transpose(A) }];
        case "trB": return [{ t: "Bᵀ", M: transpose(B) }];
    }

    const nm = op.endsWith("B") ? "B" : "A", X = store[nm];

    if (op.startsWith("det")) {
        needSquare(X, nm);
        return [{ t: `det(${nm})`, v: scalar(rref(X, false).det) }];
    }
    if (op.startsWith("inv")) {
        needSquare(X, nm);
        const n = X.length, aug = zeros(n, 2 * n);
        for (let i = 0; i < n; i++) { aug[i].set(X[i]); aug[i][n + i] = 1; }
        const res = rref(aug, true, n);
        if (res.rank < n) throw new Error(`Matriks ${nm} singular (determinan = 0), sehingga tidak punya invers.`);
        const inv = zeros(n, n);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) inv[i][j] = res.R[i][n + j];
        return [{ t: `${nm}⁻¹`, M: inv }];
    }
    if (op.startsWith("rref") || op.startsWith("gj")) {
        const res = rref(X, op.startsWith("gj"));
        return [
            { t: `RREF(${nm})`, M: res.R },
            { t: "Rank", v: String(res.rank) },
            { t: "Kolom pivot", p: res.pivots.length ? res.pivots.map(c => c + 1).join(", ") : "tidak ada" }
        ];
    }
    if (op === "luA") {
        needSquare(A, "A");
        const { P, L, U } = luDecomp(A);
        return [{ t: "P (permutasi)", M: P }, { t: "L (segitiga bawah)", M: L }, { t: "U (segitiga atas)", M: U }];
    }
    throw new Error("Operasi tidak dikenal.");
}

function showResult(items, ms) {
    $("result").hidden = false;
    const st = $("status");
    st.className = "result-status";
    st.textContent = `selesai dalam ${ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(2) + " s"}`;
    lastResults = items;
    $("resultContent").innerHTML = items.map((it, idx) =>
        `<div class="res-block"><h3>${it.t}</h3>` +
        (it.M ? `<button type="button" class="dl-btn" data-dl="${idx}">Unduh CSV</button>` + viewer(it.M, idx)
              : it.v !== undefined ? `<div class="scalar">${it.v}</div>` : `<p>${it.p}</p>`) +
        "</div>").join("");
    $("resultContent").querySelectorAll(".vwrap").forEach(el => mountViewer(el, items[+el.dataset.vid].M));

    const box = $("stepsBox");
    box.hidden = steps.length === 0;
    $("stepCount").textContent = steps.length + (skipped ? ` dari ${steps.length + skipped}` : "");
    $("stepsContent").innerHTML = steps.map(([t, h]) => `<div class="step"><h4>${t}</h4>${h}</div>`).join("") +
        (skipped ? `<p class="step">${skipped} langkah tidak ditampilkan (batas ukuran atau jumlah langkah).</p>` : "");
}

function showError(msg) {
    $("result").hidden = false;
    $("status").className = "result-status err";
    $("status").textContent = "gagal";
    $("resultContent").innerHTML = `<p class="err-msg">${msg}</p>`;
    $("stepsBox").hidden = true;
}

function run() {
    const btn = $("calc"), op = $("op").value;
    btn.disabled = true;
    $("result").hidden = false;
    $("status").className = "result-status";
    $("status").textContent = "menghitung…";
    setTimeout(() => {
        const t0 = performance.now();
        try { showResult(compute(op), performance.now() - t0); }
        catch (e) { showError(e.message); }
        btn.disabled = false;
        $("result").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 30);
}

/* ---------- Event ---------- */
["A", "B"].forEach(n => {
    $("grid" + n).addEventListener("input", e => {
        const t = e.target;
        if (t.dataset.i === undefined) return;
        const v = parseFloat(t.value.replace(",", "."));
        store[n][+t.dataset.i][+t.dataset.j] = Number.isFinite(v) ? v : 0;
    });
    /* Navigasi keyboard: panah dan Enter berpindah sel */
    $("grid" + n).addEventListener("keydown", e => {
        const t = e.target;
        if (t.dataset.i === undefined) return;
        let i = +t.dataset.i, j = +t.dataset.j;
        const M = store[n], r = M.length, c = M[0].length;
        if (e.key === "ArrowDown" || e.key === "Enter") i++;
        else if (e.key === "ArrowUp") i--;
        else if (e.key === "ArrowRight" && t.selectionStart === t.value.length) j++;
        else if (e.key === "ArrowLeft" && t.selectionStart === 0) j--;
        else return;
        if (i < 0 || j < 0 || i >= r || j >= c) return;
        e.preventDefault();
        const next = $("grid" + n).children[i * c + j];
        if (next) { next.focus(); next.select(); }
    });
    /* Tempel dari Excel / Google Sheets / CSV: mengisi mulai dari sel yang dipilih */
    $("grid" + n).addEventListener("paste", e => {
        const t = e.target;
        if (t.dataset.i === undefined) return;
        const text = (e.clipboardData || window.clipboardData).getData("text");
        const clean = text.trim();
        const sep = /[\t;]/.test(clean) ? /[\t;]/ : /\n/.test(clean) || clean.split(",").length > 2 ? /,|\s+/ : null;
        if (!sep && !/\n/.test(clean)) return;          // satu nilai: tempel biasa
        e.preventDefault();
        const rows = clean.split(/\r?\n/).map(l => sep ? l.trim().split(sep) : [l]);
        const M = store[n], i0 = +t.dataset.i, j0 = +t.dataset.j;
        const r = M.length, c = M[0].length, inputs = $("grid" + n).children;
        rows.forEach((row, di) => row.forEach((val, dj) => {
            const i = i0 + di, j = j0 + dj;
            if (i >= r || j >= c) return;
            const v = parseFloat(val.trim().replace(",", "."));
            M[i][j] = Number.isFinite(v) ? v : 0;
            inputs[i * c + j].value = String(M[i][j]);
        }));
    });
    $(n + "r").addEventListener("change", () => resize(n));
    $(n + "c").addEventListener("change", () => resize(n));
});

document.addEventListener("click", e => {
    const d = e.target.closest("[data-dl]");
    if (d) {
        const it = lastResults[+d.dataset.dl];
        if (it && it.M) downloadCSV(it.M, it.t.replace(/[^\w⁻ᵀ-]+/g, "_").replace(/_+$/, "") || "hasil");
        return;
    }
    const b = e.target.closest("[data-fill]");
    if (b) { const [n, k] = b.dataset.fill.split(":"); fill(n, k); }
});

$("calc").addEventListener("click", run);

$("sampleBtn").addEventListener("click", () => {
    setMatrix("A", [[4, -1, 0], [-1, 4, -1], [0, -1, 4]]);   // matriks kekakuan sederhana
    setMatrix("B", [[2, 1, 0], [1, 3, 1], [0, 1, 2]]);
    $("op").value = "invA";
    run();
});

/* ---------- Mulai ---------- */
setMatrix("A", [[1, 2], [3, 4]]);
setMatrix("B", [[5, 6], [7, 8]]);
