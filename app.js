(function () {
  const STORAGE_KEY = "gold-jacket-2026-app-state-v1";
  const ADMIN_CODE = "GJ2026";
  const holes = Array.from({ length: 18 }, (_, i) => i + 1);
  const teams = ["mike", "andy"];
  const teamLabels = { mike: "Team Mike", andy: "Team Andy" };

  const defaultPlayers = [
    ["Clay", 30, 26, 26, "Yes"],
    ["Mike F", 14, 15, 14, "Yes"],
    ["Andy", 18, 19, 19, "Yes"],
    ["Fartman", 5, 5, 4, "Yes"],
    ["CJ", 19, 20, 20, "Yes"],
    ["Gark", 8, 8, 8, "Yes"],
    ["Steve A", 5, 5, 4, "Yes"],
    ["Larry A", 25, 26, 26, "Yes"],
    ["Gordo", 28, 26, 26, "Yes"],
    ["Edgar", 24, 26, 26, "Yes"],
    ["Cheez", 15, 16, 16, "Yes"],
    ["Gabe N.", 17, 18, 18, "Yes"],
    ["Mike W", 17, 18, 18, "Yes"],
    ["Jake", 17, 18, 18, "Yes"],
    ["Ryan P", 28, 26, 26, "Yes"],
    ["Danny", 32, 26, 26, "Yes"],
    ["Jamie", 24, 26, 26, "Yes"],
    ["Kevin", 9, 9, 9, "Yes"],
    ["Monte", 25, 26, 26, "Yes"],
    ["Justin M", 16, 17, 17, "Yes"],
    ["Nacho", 12, 12, 12, "No"],
    ["Todd", 20, 21, 21, "No"],
    ["Mike K", 20, 21, 21, "No"],
    ["Justin D", 3, 2, 2, "No"],
  ].map(([name, index, day1Hcp, day2Hcp, eligible]) => ({ name, index, day1Hcp, day2Hcp, eligible }));

  const state = loadState();
  const app = document.getElementById("app");
  let syncMode = "local";
  let syncStatus = "Saved on this device";
  let suppressRemoteSave = false;
  let saveTimer = null;
  let remoteUpdateWaiting = false;

  function createState() {
    return {
      view: "scorecards",
      selectedDay: 1,
      selectedMatch: 1,
      players: defaultPlayers,
      matches: [1, 2].flatMap((day) =>
        Array.from({ length: 6 }, (_, i) => createMatch(day, i + 1))
      ),
    };
  }

  function createMatch(day, match) {
    return {
      day,
      match,
      course: "",
      scorer: "",
      teams: {
        mike: createTeam("Team Mike"),
        andy: createTeam("Team Andy"),
      },
    };
  }

  function createTeam(name) {
    return {
      name,
      players: ["", ""],
      gross: [Array(18).fill(""), Array(18).fill("")],
      used: Array(18).fill(""),
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createState();
      const parsed = JSON.parse(raw);
      const fresh = createState();
      return {
        ...fresh,
        ...parsed,
        players: Array.isArray(parsed.players) ? parsed.players : fresh.players,
        matches: Array.isArray(parsed.matches) ? parsed.matches : fresh.matches,
      };
    } catch {
      return createState();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  async function initServerSync() {
    if (location.protocol === "file:") return;
    try {
      const response = await fetch("/api/state", { cache: "no-store" });
      if (!response.ok) throw new Error("No shared server");
      const text = await response.text();
      syncMode = "server";
      syncStatus = "Connected live";
      if (text.trim()) {
        Object.keys(state).forEach((key) => delete state[key]);
        Object.assign(state, createState(), JSON.parse(text));
      } else {
        await pushStateToServer();
      }
      connectEvents();
      render();
    } catch {
      syncMode = "local";
      syncStatus = "Saved on this device";
      render();
    }
  }

  async function pushStateToServer() {
    if (syncMode !== "server") return;
    try {
      syncStatus = "Syncing";
      await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state),
      });
      syncStatus = "Connected live";
    } catch {
      syncStatus = "Connection lost";
    }
  }

  async function pushPatch(path, value) {
    if (syncMode !== "server") return;
    try {
      syncStatus = "Syncing";
      await fetch("/api/patch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, value }),
      });
      syncStatus = "Connected live";
    } catch {
      syncStatus = "Connection lost";
    }
  }

  function connectEvents() {
    if (!window.EventSource) return;
    const events = new EventSource("/api/events");
    events.addEventListener("state", (event) => {
      try {
        const incoming = JSON.parse(event.data);
        const localUi = getLocalUiState();
        suppressRemoteSave = true;
        Object.keys(state).forEach((key) => delete state[key]);
        Object.assign(state, createState(), incoming);
        Object.assign(state, localUi);
        syncStatus = "Connected live";
        if (isEditingField()) {
          remoteUpdateWaiting = true;
          saveState();
        } else {
          remoteUpdateWaiting = false;
          render();
        }
      } finally {
        suppressRemoteSave = false;
      }
    });
    events.addEventListener("error", () => {
      syncStatus = "Reconnecting";
      render();
    });
  }

  function getLocalUiState() {
    return {
      view: state.view,
      selectedDay: state.selectedDay,
      selectedMatch: state.selectedMatch,
    };
  }

  function isEditingField() {
    const element = document.activeElement;
    if (!element) return false;
    return element.matches("input, select, textarea");
  }

  function renderAfterEditingIfNeeded() {
    if (!remoteUpdateWaiting) return;
    remoteUpdateWaiting = false;
    render();
  }

  function render() {
    saveState();
    app.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <div class="brand">
            <h1>Gold Jacket 2026 Scorekeeper</h1>
            <p>${summaryLine()} · ${syncStatus}</p>
          </div>
          <div class="actions">
            <button type="button" data-action="export">Export</button>
            <button type="button" data-action="import">Import</button>
            <button type="button" class="danger" data-action="reset">Reset</button>
            <input class="file-input" type="file" accept="application/json" />
          </div>
        </header>
        <nav class="tabs">
          ${tabButton("scorecards", "Scorecards")}
          ${tabButton("summary", "Summary")}
          ${tabButton("setup", "Setup")}
          ${tabButton("players", "Players")}
        </nav>
        <main class="main">${viewHtml()}</main>
      </div>
    `;
    bindEvents();
  }

  function tabButton(id, label) {
    return `<button type="button" class="tab ${state.view === id ? "active" : ""}" data-view="${id}">${label}</button>`;
  }

  function viewHtml() {
    if (state.view === "setup") return setupView();
    if (state.view === "summary") return summaryView();
    if (state.view === "players") return playersView();
    return scorecardsView();
  }

  function summaryLine() {
    const totals = teamTotals();
    const leader = totals.mike === totals.andy ? "Tied" : totals.mike > totals.andy ? "Team Mike leads" : "Team Andy leads";
    return `${leader} ${formatNumber(totals.mike)}-${formatNumber(totals.andy)}`;
  }

  function scorecardsView() {
    const match = getMatch(state.selectedDay, state.selectedMatch);
    const result = matchResult(match);
    return `
      <section class="toolbar">
        ${selectField("Day", "selectedDay", [1, 2], state.selectedDay)}
        ${selectField("Match", "selectedMatch", [1, 2, 3, 4, 5, 6], state.selectedMatch)}
        <label class="field">Course<input data-match-field="course" value="${esc(match.course)}" /></label>
        <label class="field">Scorer<input data-match-field="scorer" value="${esc(match.scorer)}" /></label>
      </section>
      <section class="panel">
        <div class="panel-title">Day ${match.day} ${match.day === 1 ? "Best Ball" : "Four-Ball Match Play"} - Match ${match.match}</div>
        <div class="grid-wrap">
          ${teamScoreTable(match, "mike", result)}
          ${teamScoreTable(match, "andy", result)}
        </div>
      </section>
      <section class="summary-strip">
        <div class="metric"><span>Team Mike Points</span><strong>${formatNumber(result.matchPoints.mike)}</strong></div>
        <div class="metric"><span>Team Andy Points</span><strong>${formatNumber(result.matchPoints.andy)}</strong></div>
        <div class="metric"><span>Winner</span><strong>${result.winner}</strong></div>
        <div class="metric"><span>Use Alerts</span><strong>${useAlerts(match)}</strong></div>
      </section>
    `;
  }

  function teamScoreTable(match, teamKey, result) {
    const team = match.teams[teamKey];
    const usedScores = usedScoresForTeam(team);
    const totals = playerTotals(team);
    const useCounts = getUseCounts(team);
    const points = match.day === 2 ? result.holePoints[teamKey] : [];
    const running = match.day === 2 ? runningTotals(points) : runningTotals(usedScores.map((v) => numberOrBlank(v)));
    return `
      <div class="team-block">
        <table class="score-table">
          <thead>
            <tr>
              <th class="label">${teamLabels[teamKey]}</th>
              ${holes.map((h) => `<th>${h}</th>`).join("")}
              <th class="final">Final</th>
              <th>Uses</th>
            </tr>
          </thead>
          <tbody>
            ${[0, 1].map((idx) => playerScoreRow(match, teamKey, idx, totals[idx], useCounts[idx])).join("")}
            <tr>
              <td class="label computed">Score Used</td>
              ${usedScores.map((score) => `<td class="computed">${display(score)}</td>`).join("")}
              <td class="final">${formatNumber(sumNumbers(usedScores))}</td>
              <td></td>
            </tr>
            <tr>
              <td class="label">Used Player</td>
              ${holes.map((_, h) => usedSelect(match, teamKey, h)).join("")}
              <td class="final"></td>
              <td></td>
            </tr>
            ${match.day === 2 ? `
              <tr>
                <td class="label computed">Hole Points</td>
                ${points.map((point) => `<td class="computed">${display(point)}</td>`).join("")}
                <td class="final">${formatNumber(sumNumbers(points))}</td>
                <td></td>
              </tr>
            ` : ""}
            <tr>
              <td class="label computed">Running Total</td>
              ${running.map((value) => `<td class="computed">${display(value)}</td>`).join("")}
              <td class="final">${display(running.at(-1))}</td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  function playerScoreRow(match, teamKey, playerIndex, total, useCount) {
    const team = match.teams[teamKey];
    return `
      <tr>
        <td class="label input-name">
          <select data-player="${match.day}:${match.match}:${teamKey}:${playerIndex}">
            <option value="">${teamLabels[teamKey]} Player ${playerIndex + 1}</option>
            ${state.players.map((player) => `<option value="${esc(player.name)}" ${team.players[playerIndex] === player.name ? "selected" : ""}>${esc(player.name)}</option>`).join("")}
          </select>
        </td>
        ${holes.map((_, h) => `
          <td><input type="number" min="1" max="12" inputmode="numeric" value="${esc(team.gross[playerIndex][h])}" data-score="${match.day}:${match.match}:${teamKey}:${playerIndex}:${h}" /></td>
        `).join("")}
        <td class="final">${formatNumber(total)}</td>
        <td>${useCount}</td>
      </tr>
    `;
  }

  function usedSelect(match, teamKey, holeIndex) {
    const team = match.teams[teamKey];
    return `
      <td>
        <select class="used-select" data-used="${match.day}:${match.match}:${teamKey}:${holeIndex}">
          <option value=""></option>
          ${team.players.map((name, idx) => `<option value="${idx}" ${String(team.used[holeIndex]) === String(idx) ? "selected" : ""}>${esc(name || `Player ${idx + 1}`)}</option>`).join("")}
        </select>
      </td>
    `;
  }

  function setupView() {
    return `
      <section class="panel">
        <div class="panel-title">Match Setup</div>
        <div class="grid-wrap">
          <table class="setup-grid">
            <thead>
              <tr>
                <th>Day</th><th>Match</th><th>Team Mike P1</th><th>Team Mike P2</th><th>Team Andy P1</th><th>Team Andy P2</th><th>Course</th><th>Scorer</th>
              </tr>
            </thead>
            <tbody>
              ${state.matches.map((match) => `
                <tr>
                  <td>${match.day}</td>
                  <td>${match.match}</td>
                  ${setupPlayerCell(match, "mike", 0)}
                  ${setupPlayerCell(match, "mike", 1)}
                  ${setupPlayerCell(match, "andy", 0)}
                  ${setupPlayerCell(match, "andy", 1)}
                  <td><input data-setup-field="${match.day}:${match.match}:course" value="${esc(match.course)}" /></td>
                  <td><input data-setup-field="${match.day}:${match.match}:scorer" value="${esc(match.scorer)}" /></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function setupPlayerCell(match, teamKey, index) {
    return `
      <td>
        <select data-player="${match.day}:${match.match}:${teamKey}:${index}">
          <option value=""></option>
          ${state.players.map((player) => `<option value="${esc(player.name)}" ${match.teams[teamKey].players[index] === player.name ? "selected" : ""}>${esc(player.name)}</option>`).join("")}
        </select>
      </td>
    `;
  }

  function summaryView() {
    const standings = goldStandings();
    const rows = state.matches.map((match) => {
      const result = matchResult(match);
      return `
        <tr>
          <td>${match.day}</td>
          <td>${match.match}</td>
          <td>${teamLabels.mike}</td>
          <td>${teamLabels.andy}</td>
          <td>${formatNumber(result.matchPoints.mike)}</td>
          <td>${formatNumber(result.matchPoints.andy)}</td>
          <td>${result.winner}</td>
          <td class="${useAlerts(match) ? "status-warn" : "status-good"}">${useAlerts(match)}</td>
        </tr>
      `;
    }).join("");
    const totals = teamTotals();
    return `
      <section class="summary-strip">
        <div class="metric"><span>Team Mike</span><strong>${formatNumber(totals.mike)}</strong></div>
        <div class="metric"><span>Team Andy</span><strong>${formatNumber(totals.andy)}</strong></div>
        <div class="metric"><span>Leader</span><strong>${totals.mike === totals.andy ? "Tie" : totals.mike > totals.andy ? "Team Mike" : "Team Andy"}</strong></div>
        <div class="metric"><span>Open Use Alerts</span><strong>${state.matches.reduce((sum, match) => sum + useAlerts(match), 0)}</strong></div>
      </section>
      <div class="split">
        <section class="panel">
          <div class="panel-title">Team Matches</div>
          <div class="grid-wrap">
            <table>
              <thead><tr><th>Day</th><th>Match</th><th>Team Mike</th><th>Team Andy</th><th>Mike Pts</th><th>Andy Pts</th><th>Winner</th><th>Use Alerts</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </section>
        <section class="panel">
          <div class="panel-title">Gold Jacket Top 5</div>
          <div class="grid-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Player</th><th>Total Net</th></tr></thead>
              <tbody>${standings.filter((row) => typeof row.finalRank === "number").slice(0, 5).map((row) => `<tr><td>${row.finalRank}</td><td>${esc(row.name)}</td><td>${display(row.totalNet)}</td></tr>`).join("") || `<tr><td colspan="3" class="empty">No completed two-day totals yet</td></tr>`}</tbody>
            </table>
          </div>
        </section>
      </div>
      <section class="panel" style="margin-top:16px">
        <div class="panel-title">Gold Jacket Standings</div>
        <div class="grid-wrap">
          <table class="standings-grid">
            <thead><tr><th>Player</th><th>Eligible</th><th>Day 1 HCP</th><th>Day 1 Gross</th><th>Day 1 Net</th><th>Day 1 Rank</th><th>Day 2 HCP</th><th>Day 2 Gross</th><th>Day 2 Net</th><th>Total Net</th><th>Final Rank</th></tr></thead>
            <tbody>
              ${standings.map((row) => `
                <tr>
                  <td>${esc(row.name)}</td><td>${row.eligible}</td><td>${row.day1Hcp}</td><td>${display(row.day1Gross)}</td><td>${display(row.day1Net)}</td><td>${display(row.day1Rank)}</td>
                  <td>${row.day2Hcp}</td><td>${display(row.day2Gross)}</td><td>${display(row.day2Net)}</td><td>${display(row.totalNet)}</td><td>${display(row.finalRank)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function playersView() {
    return `
      <section class="panel">
        <div class="panel-title">Players</div>
        <div class="grid-wrap">
          <table class="player-grid">
            <thead><tr><th>Player</th><th>GJ Index</th><th>Day 1 HCP</th><th>Day 2 HCP</th><th>Eligible</th></tr></thead>
            <tbody>
              ${state.players.map((player, index) => `
                <tr>
                  <td><input data-player-db="${index}:name" value="${esc(player.name)}" /></td>
                  <td><input type="number" data-player-db="${index}:index" value="${esc(player.index)}" /></td>
                  <td><input type="number" data-player-db="${index}:day1Hcp" value="${esc(player.day1Hcp)}" /></td>
                  <td><input type="number" data-player-db="${index}:day2Hcp" value="${esc(player.day2Hcp)}" /></td>
                  <td><select data-player-db="${index}:eligible"><option ${player.eligible === "Yes" ? "selected" : ""}>Yes</option><option ${player.eligible === "No" ? "selected" : ""}>No</option></select></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function bindEvents() {
    document.querySelectorAll("[data-view]").forEach((button) => {
      button.addEventListener("click", () => {
        state.view = button.dataset.view;
        render();
      });
    });

    document.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => handleAction(button.dataset.action));
    });

    document.querySelector(".file-input").addEventListener("change", importFile);

    document.querySelectorAll("[data-player]").forEach((field) => {
      field.addEventListener("change", () => {
        const [day, match, teamKey, index] = field.dataset.player.split(":");
        const matchIndex = getMatchIndex(Number(day), Number(match));
        state.matches[matchIndex].teams[teamKey].players[Number(index)] = field.value;
        pushPatch(["matches", matchIndex, "teams", teamKey, "players", Number(index)], field.value);
        render();
      });
      field.addEventListener("blur", renderAfterEditingIfNeeded);
    });

    document.querySelectorAll("[data-score]").forEach((field) => {
      field.addEventListener("input", () => {
        const [day, match, teamKey, playerIndex, holeIndex] = field.dataset.score.split(":");
        const matchIndex = getMatchIndex(Number(day), Number(match));
        state.matches[matchIndex].teams[teamKey].gross[Number(playerIndex)][Number(holeIndex)] = field.value;
        saveState();
      });
      field.addEventListener("change", () => {
        const [day, match, teamKey, playerIndex, holeIndex] = field.dataset.score.split(":");
        const matchIndex = getMatchIndex(Number(day), Number(match));
        state.matches[matchIndex].teams[teamKey].gross[Number(playerIndex)][Number(holeIndex)] = field.value;
        pushPatch(["matches", matchIndex, "teams", teamKey, "gross", Number(playerIndex), Number(holeIndex)], field.value);
        render();
      });
      field.addEventListener("blur", renderAfterEditingIfNeeded);
    });

    document.querySelectorAll("[data-used]").forEach((field) => {
      field.addEventListener("change", () => {
        const [day, match, teamKey, holeIndex] = field.dataset.used.split(":");
        const matchIndex = getMatchIndex(Number(day), Number(match));
        state.matches[matchIndex].teams[teamKey].used[Number(holeIndex)] = field.value;
        pushPatch(["matches", matchIndex, "teams", teamKey, "used", Number(holeIndex)], field.value);
        render();
      });
      field.addEventListener("blur", renderAfterEditingIfNeeded);
    });

    document.querySelectorAll("[data-match-field]").forEach((field) => {
      field.addEventListener("input", () => {
        const matchIndex = getMatchIndex(state.selectedDay, state.selectedMatch);
        state.matches[matchIndex][field.dataset.matchField] = field.value;
        pushPatch(["matches", matchIndex, field.dataset.matchField], field.value);
        saveState();
      });
      field.addEventListener("blur", renderAfterEditingIfNeeded);
    });

    document.querySelectorAll("[data-setup-field]").forEach((field) => {
      field.addEventListener("input", () => {
        const [day, match, key] = field.dataset.setupField.split(":");
        const matchIndex = getMatchIndex(Number(day), Number(match));
        state.matches[matchIndex][key] = field.value;
        pushPatch(["matches", matchIndex, key], field.value);
        saveState();
      });
      field.addEventListener("blur", renderAfterEditingIfNeeded);
    });

    document.querySelectorAll("[data-player-db]").forEach((field) => {
      field.addEventListener("change", () => {
        const [index, key] = field.dataset.playerDb.split(":");
        const player = state.players[Number(index)];
        const previousName = player.name;
        player[key] = key === "eligible" || key === "name" ? field.value : Number(field.value || 0);
        if (key === "name") renamePlayer(previousName, field.value);
        pushStateToServer();
        render();
      });
      field.addEventListener("blur", renderAfterEditingIfNeeded);
    });

    document.querySelectorAll("[name='selectedDay'], [name='selectedMatch']").forEach((field) => {
      field.addEventListener("change", () => {
        state[field.name] = Number(field.value);
        render();
      });
    });
  }

  function handleAction(action) {
    if (action === "export") return exportData();
    if (action === "import") {
      if (!checkAdmin()) return;
      return document.querySelector(".file-input").click();
    }
    if (action === "reset" && confirm("Reset all scoring data?")) {
      if (!checkAdmin()) return;
      const fresh = createState();
      Object.keys(state).forEach((key) => delete state[key]);
      Object.assign(state, fresh);
      pushStateToServer();
      render();
    }
  }

  function checkAdmin() {
    return prompt("Admin code") === ADMIN_CODE;
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gold-jacket-2026-scorekeeper.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function importFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        Object.keys(state).forEach((key) => delete state[key]);
        Object.assign(state, createState(), imported);
        pushStateToServer();
        render();
      } catch {
        alert("That file was not a valid Gold Jacket export.");
      }
    };
    reader.readAsText(file);
  }

  function selectField(label, name, values, selected) {
    return `
      <label class="field">${label}
        <select name="${name}">
          ${values.map((value) => `<option value="${value}" ${Number(selected) === Number(value) ? "selected" : ""}>${value}</option>`).join("")}
        </select>
      </label>
    `;
  }

  function getMatch(day, match) {
    return state.matches.find((item) => item.day === day && item.match === match);
  }

  function getMatchIndex(day, match) {
    return state.matches.findIndex((item) => item.day === day && item.match === match);
  }

  function getUseCounts(team) {
    return [0, 1].map((idx) => team.used.filter((value) => String(value) === String(idx)).length);
  }

  function useAlerts(match) {
    return teams.reduce((total, teamKey) => total + getUseCounts(match.teams[teamKey]).filter((count) => count < 6).length, 0);
  }

  function playerTotals(team) {
    return [0, 1].map((idx) => sumNumbers(team.gross[idx]));
  }

  function usedScoresForTeam(team) {
    return holes.map((_, h) => {
      const used = team.used[h];
      if (used === "" || used === null || used === undefined) return "";
      return numberOrBlank(team.gross[Number(used)][h]);
    });
  }

  function matchResult(match) {
    const mikeUsed = usedScoresForTeam(match.teams.mike);
    const andyUsed = usedScoresForTeam(match.teams.andy);
    if (match.day === 1) {
      const mikeTotal = sumNumbers(mikeUsed);
      const andyTotal = sumNumbers(andyUsed);
      const complete = countNumbers(mikeUsed) > 0 && countNumbers(andyUsed) > 0;
      const mikePoints = !complete ? 0 : mikeTotal < andyTotal ? 1 : mikeTotal === andyTotal ? 0.5 : 0;
      const andyPoints = !complete ? 0 : 1 - mikePoints;
      return {
        matchPoints: { mike: mikePoints, andy: andyPoints },
        holePoints: { mike: [], andy: [] },
        winner: !complete ? "Open" : mikePoints === andyPoints ? "Tie" : mikePoints > andyPoints ? "Team Mike" : "Team Andy",
      };
    }
    const holePointsMike = holes.map((_, h) => {
      const m = numberOrBlank(mikeUsed[h]);
      const a = numberOrBlank(andyUsed[h]);
      if (m === "" || a === "") return "";
      return m < a ? 1 : m === a ? 0.5 : 0;
    });
    const holePointsAndy = holePointsMike.map((point) => (point === "" ? "" : 1 - point));
    const mikeTotal = sumNumbers(holePointsMike);
    const andyTotal = sumNumbers(holePointsAndy);
    const complete = countNumbers(holePointsMike) > 0;
    const mikePoints = !complete ? 0 : mikeTotal > andyTotal ? 1 : mikeTotal === andyTotal ? 0.5 : 0;
    const andyPoints = !complete ? 0 : 1 - mikePoints;
    return {
      matchPoints: { mike: mikePoints, andy: andyPoints },
      holePoints: { mike: holePointsMike, andy: holePointsAndy },
      winner: !complete ? "Open" : mikePoints === andyPoints ? "Tie" : mikePoints > andyPoints ? "Team Mike" : "Team Andy",
    };
  }

  function teamTotals() {
    return state.matches.reduce(
      (totals, match) => {
        const result = matchResult(match);
        totals.mike += result.matchPoints.mike;
        totals.andy += result.matchPoints.andy;
        return totals;
      },
      { mike: 0, andy: 0 }
    );
  }

  function goldStandings() {
    const rows = state.players.map((player) => {
      const day1Gross = grossForPlayer(player.name, 1);
      const day2Gross = grossForPlayer(player.name, 2);
      const day1Net = day1Gross === "" ? "" : day1Gross - Number(player.day1Hcp || 0);
      const day2Net = day2Gross === "" ? "" : day2Gross - Number(player.day2Hcp || 0);
      const totalNet = day1Net === "" || day2Net === "" ? "" : day1Net + day2Net;
      return { ...player, day1Gross, day2Gross, day1Net, day2Net, totalNet, day1Rank: "", finalRank: "" };
    });
    rankRows(rows, "day1Net", "day1Rank");
    rankRows(rows, "totalNet", "finalRank");
    return rows.sort((a, b) => rankSort(a.finalRank, b.finalRank) || rankSort(a.day1Rank, b.day1Rank) || a.name.localeCompare(b.name));
  }

  function grossForPlayer(name, day) {
    if (!name) return "";
    let gross = 0;
    let count = 0;
    state.matches.filter((match) => match.day === day).forEach((match) => {
      teams.forEach((teamKey) => {
        match.teams[teamKey].players.forEach((playerName, idx) => {
          if (playerName === name) {
            match.teams[teamKey].gross[idx].forEach((score) => {
              const value = numberOrBlank(score);
              if (value !== "") {
                gross += value;
                count += 1;
              }
            });
          }
        });
      });
    });
    return count === 0 ? "" : gross;
  }

  function rankRows(rows, valueKey, rankKey) {
    const eligible = rows
      .filter((row) => row.eligible === "Yes" && row[valueKey] !== "")
      .map((row) => row[valueKey])
      .sort((a, b) => a - b);
    rows.forEach((row) => {
      row[rankKey] = row.eligible !== "Yes" ? "Not Eligible" : row[valueKey] === "" ? "" : eligible.filter((value) => value < row[valueKey]).length + 1;
    });
  }

  function rankSort(a, b) {
    const aNum = typeof a === "number" ? a : 999;
    const bNum = typeof b === "number" ? b : 999;
    return aNum - bNum;
  }

  function runningTotals(values) {
    let running = 0;
    return values.map((value) => {
      const numeric = numberOrBlank(value);
      if (numeric === "") return "";
      running += numeric;
      return running;
    });
  }

  function sumNumbers(values) {
    return values.reduce((sum, value) => {
      const numeric = numberOrBlank(value);
      return numeric === "" ? sum : sum + numeric;
    }, 0);
  }

  function countNumbers(values) {
    return values.filter((value) => numberOrBlank(value) !== "").length;
  }

  function numberOrBlank(value) {
    if (value === "" || value === null || value === undefined) return "";
    const number = Number(value);
    return Number.isFinite(number) ? number : "";
  }

  function display(value) {
    if (typeof value === "string") return esc(value);
    return value === "" || value === null || value === undefined ? "" : formatNumber(value);
  }

  function formatNumber(value) {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return String(value ?? "");
    return Number.isInteger(number) ? String(number) : number.toFixed(1);
  }

  function renamePlayer(previousName, nextName) {
    if (!previousName || previousName === nextName) return;
    state.matches.forEach((match) => {
      teams.forEach((teamKey) => {
        match.teams[teamKey].players = match.teams[teamKey].players.map((name) => (name === previousName ? nextName : name));
      });
    });
  }

  function esc(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  render();
  initServerSync();
})();
