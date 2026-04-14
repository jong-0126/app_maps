(function () {
  "use strict";

  const STORAGE_KEY = "ddak-arrival-mvp";
  const TICK_INTERVAL_MS = 1000;
  const INCIDENT_CHECK_MS = 9000;

  const PLACE_PRESETS = [
    "집",
    "회사",
    "강남역",
    "성수역",
    "서울역",
    "잠실역",
    "판교테크노밸리",
    "인천공항",
    "홍대입구역",
    "삼성서울병원",
    "광화문",
    "여의도",
    "코엑스",
    "건대입구역",
  ];

  const ROUTE_TEMPLATES = [
    {
      id: "stable",
      label: "정시 우선 루트",
      baseTransport: {
        balanced: "지하철 + 짧은 도보",
        transit: "지하철 중심",
        driving: "간선 도로 회피 자동차",
      },
      durationFactor: {
        balanced: 1.02,
        transit: 0.98,
        driving: 1.08,
      },
      trafficSensitivity: 0.54,
      variabilityBase: 8,
      costBase: 4200,
      walkingBase: 8,
      baseConfidence: 88,
      notes: ["변동성 낮음", "정시 도착률 우선"],
    },
    {
      id: "balanced",
      label: "균형 루트",
      baseTransport: {
        balanced: "버스 + 지하철 연계",
        transit: "급행 + 환승 최소",
        driving: "자동차 + 환승 주차",
      },
      durationFactor: {
        balanced: 0.96,
        transit: 0.94,
        driving: 0.99,
      },
      trafficSensitivity: 0.74,
      variabilityBase: 11,
      costBase: 5600,
      walkingBase: 6,
      baseConfidence: 82,
      notes: ["속도와 안정성 균형", "현재 교통 상황 반영"],
    },
    {
      id: "economy",
      label: "절약 루트",
      baseTransport: {
        balanced: "버스 + 도보",
        transit: "버스 중심",
        driving: "대중교통 대체",
      },
      durationFactor: {
        balanced: 1.11,
        transit: 1.08,
        driving: 1.16,
      },
      trafficSensitivity: 0.92,
      variabilityBase: 15,
      costBase: 2600,
      walkingBase: 12,
      baseConfidence: 75,
      notes: ["비용 절약", "혼잡 영향 큼"],
    },
  ];

  const DEFAULT_STATE = {
    settings: {
      defaultBuffer: 10,
      riskMode: "standard",
      walkingRange: "medium",
      notifications: false,
    },
    favorites: ["집", "회사", "강남역", "인천공항"],
    schedules: [],
    lastPlan: null,
    selectedRouteId: null,
    liveTrip: null,
  };

  const DOM = {};
  let appState = loadState();
  let clockTimer = null;
  let tripTimer = null;
  let incidentTimer = null;
  let toastTimer = null;
  let notificationTimer = null;

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    cacheDom();
    bindEvents();
    seedDefaults();
    populatePlaceOptions();
    applySettingsToForm();
    syncClock();
    renderAll();
    clockTimer = window.setInterval(syncClock, 1000);
  }

  function cacheDom() {
    DOM.tabs = Array.from(document.querySelectorAll(".tab"));
    DOM.views = Array.from(document.querySelectorAll(".view"));
    DOM.liveClock = document.getElementById("liveClock");
    DOM.heroProbability = document.getElementById("heroProbability");
    DOM.heroSchedules = document.getElementById("heroSchedules");
    DOM.plannerForm = document.getElementById("plannerForm");
    DOM.eventTitleInput = document.getElementById("eventTitleInput");
    DOM.originInput = document.getElementById("originInput");
    DOM.destinationInput = document.getElementById("destinationInput");
    DOM.arrivalInput = document.getElementById("arrivalInput");
    DOM.prioritySelect = document.getElementById("prioritySelect");
    DOM.transportSelect = document.getElementById("transportSelect");
    DOM.bufferInput = document.getElementById("bufferInput");
    DOM.bufferOutput = document.getElementById("bufferOutput");
    DOM.swapLocationsBtn = document.getElementById("swapLocationsBtn");
    DOM.saveFavoriteBtn = document.getElementById("saveFavoriteBtn");
    DOM.importScheduleBtn = document.getElementById("importScheduleBtn");
    DOM.favoritesList = document.getElementById("favoritesList");
    DOM.homeScheduleList = document.getElementById("homeScheduleList");
    DOM.routeSummary = document.getElementById("routeSummary");
    DOM.routeCards = document.getElementById("routeCards");
    DOM.savePlanBtn = document.getElementById("savePlanBtn");
    DOM.startTripBtn = document.getElementById("startTripBtn");
    DOM.rerouteBtn = document.getElementById("rerouteBtn");
    DOM.tripStatus = document.getElementById("tripStatus");
    DOM.tripUpdates = document.getElementById("tripUpdates");
    DOM.tripResetBtn = document.getElementById("tripResetBtn");
    DOM.scheduleForm = document.getElementById("scheduleForm");
    DOM.scheduleTitleInput = document.getElementById("scheduleTitleInput");
    DOM.scheduleDestinationInput = document.getElementById("scheduleDestinationInput");
    DOM.scheduleArrivalInput = document.getElementById("scheduleArrivalInput");
    DOM.scheduleOriginInput = document.getElementById("scheduleOriginInput");
    DOM.scheduleBufferSelect = document.getElementById("scheduleBufferSelect");
    DOM.scheduleList = document.getElementById("scheduleList");
    DOM.defaultBufferInput = document.getElementById("defaultBufferInput");
    DOM.defaultBufferOutput = document.getElementById("defaultBufferOutput");
    DOM.riskModeSelect = document.getElementById("riskModeSelect");
    DOM.walkingRangeSelect = document.getElementById("walkingRangeSelect");
    DOM.notificationsInput = document.getElementById("notificationsInput");
    DOM.placeOptions = document.getElementById("placeOptions");
    DOM.toast = document.getElementById("toast");
  }

  function bindEvents() {
    DOM.tabs.forEach((tab) => {
      tab.addEventListener("click", () => switchTab(tab.dataset.tab));
    });

    DOM.bufferInput.addEventListener("input", () => {
      DOM.bufferOutput.textContent = `${DOM.bufferInput.value}분`;
    });

    DOM.defaultBufferInput.addEventListener("input", () => {
      DOM.defaultBufferOutput.textContent = `${DOM.defaultBufferInput.value}분`;
      appState.settings.defaultBuffer = Number(DOM.defaultBufferInput.value);
      DOM.bufferInput.value = String(appState.settings.defaultBuffer);
      DOM.bufferOutput.textContent = `${appState.settings.defaultBuffer}분`;
      persistState();
    });

    DOM.riskModeSelect.addEventListener("change", () => {
      appState.settings.riskMode = DOM.riskModeSelect.value;
      persistState();
      rerunPlanIfPossible();
    });

    DOM.walkingRangeSelect.addEventListener("change", () => {
      appState.settings.walkingRange = DOM.walkingRangeSelect.value;
      persistState();
      rerunPlanIfPossible();
    });

    DOM.notificationsInput.addEventListener("change", () => {
      appState.settings.notifications = DOM.notificationsInput.checked;
      persistState();
      if (appState.settings.notifications) {
        requestBrowserNotificationPermission();
      }
    });

    DOM.plannerForm.addEventListener("submit", handlePlannerSubmit);
    DOM.swapLocationsBtn.addEventListener("click", handleSwapLocations);
    DOM.saveFavoriteBtn.addEventListener("click", saveCurrentDestinationAsFavorite);
    DOM.importScheduleBtn.addEventListener("click", importNextScheduleIntoPlanner);
    DOM.savePlanBtn.addEventListener("click", saveCurrentPlanAsSchedule);
    DOM.startTripBtn.addEventListener("click", startMonitoringTrip);
    DOM.rerouteBtn.addEventListener("click", simulateIncident);
    DOM.tripResetBtn.addEventListener("click", resetLiveTrip);
    DOM.scheduleForm.addEventListener("submit", handleScheduleSubmit);
  }

  function seedDefaults() {
    if (!appState.schedules.length) {
      const now = new Date();
      appState.schedules = [
        {
          id: createId("schedule"),
          title: "출근",
          origin: "집",
          destination: "회사",
          arrivalTime: toLocalInputValue(addHours(now, 14)),
          buffer: 15,
        },
        {
          id: createId("schedule"),
          title: "공항 이동",
          origin: "강남역",
          destination: "인천공항",
          arrivalTime: toLocalInputValue(addHours(now, 22)),
          buffer: 20,
        },
        {
          id: createId("schedule"),
          title: "병원 예약",
          origin: "집",
          destination: "삼성서울병원",
          arrivalTime: toLocalInputValue(addHours(now, 30)),
          buffer: 15,
        },
      ];
      persistState();
    }

    if (!DOM.arrivalInput.value) {
      DOM.arrivalInput.value = toLocalInputValue(roundToFiveMinutes(addHours(new Date(), 2)));
    }

    if (!DOM.scheduleArrivalInput.value) {
      DOM.scheduleArrivalInput.value = toLocalInputValue(roundToFiveMinutes(addHours(new Date(), 6)));
    }
  }

  function applySettingsToForm() {
    DOM.bufferInput.value = String(appState.settings.defaultBuffer);
    DOM.bufferOutput.textContent = `${appState.settings.defaultBuffer}분`;
    DOM.defaultBufferInput.value = String(appState.settings.defaultBuffer);
    DOM.defaultBufferOutput.textContent = `${appState.settings.defaultBuffer}분`;
    DOM.riskModeSelect.value = appState.settings.riskMode;
    DOM.walkingRangeSelect.value = appState.settings.walkingRange;
    DOM.notificationsInput.checked = appState.settings.notifications;
  }

  function populatePlaceOptions() {
    const values = Array.from(
      new Set([...PLACE_PRESETS, ...appState.favorites, ...appState.schedules.flatMap((item) => [item.origin, item.destination])])
    )
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "ko-KR"));

    DOM.placeOptions.innerHTML = values
      .map((value) => `<option value="${escapeHtml(value)}"></option>`)
      .join("");
  }

  function switchTab(tabName) {
    DOM.tabs.forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.tab === tabName);
    });
    DOM.views.forEach((view) => {
      view.classList.toggle("active", view.id === `view-${tabName}`);
    });
  }

  function handlePlannerSubmit(event) {
    event.preventDefault();

    const origin = DOM.originInput.value.trim();
    const destination = DOM.destinationInput.value.trim();
    const arrivalTime = DOM.arrivalInput.value;
    const title = DOM.eventTitleInput.value.trim();

    if (!origin || !destination || !arrivalTime) {
      showToast("출발지, 목적지, 도착 시각을 모두 입력해 주세요.");
      return;
    }

    const arrivalDate = new Date(arrivalTime);
    if (Number.isNaN(arrivalDate.getTime()) || arrivalDate <= new Date()) {
      showToast("도착 시각은 현재보다 이후여야 합니다.");
      return;
    }

    const request = {
      origin,
      destination,
      arrivalTime,
      title,
      priority: DOM.prioritySelect.value,
      transport: DOM.transportSelect.value,
      buffer: Number(DOM.bufferInput.value),
    };

    const plan = buildPlan(request);
    appState.lastPlan = plan;
    appState.selectedRouteId = plan.recommendedRouteId;

    if (appState.liveTrip) {
      resetLiveTrip(true);
    }

    persistState();
    renderAll();
    scheduleDepartureAlert();
    switchTab("routes");
    showToast(`${formatRelativeDeparture(plan.summary.departureAt)} 기준으로 출발 계획을 만들었습니다.`);
  }

  function buildPlan(request) {
    const arrivalDate = new Date(request.arrivalTime);
    const traffic = deriveTrafficProfile(arrivalDate);
    const riskFactor = getRiskFactor(appState.settings.riskMode);
    const baseDuration = deriveBaseDuration(request.origin, request.destination);

    const routes = ROUTE_TEMPLATES.map((template) => {
      const duration = Math.max(
        18,
        Math.round(
          baseDuration * template.durationFactor[request.transport] +
            traffic.intensity * 18 * template.trafficSensitivity +
            traffic.events.length * 2
        )
      );
      const variability = Math.round(template.variabilityBase + traffic.intensity * 11 + riskFactor * 2);
      const bufferWithRisk = Math.round(request.buffer * riskFactor + variability * 0.35);
      const departureAt = new Date(arrivalDate.getTime() - (duration + bufferWithRisk) * 60000);
      const probability = clamp(
        Math.round(
          template.baseConfidence +
            request.buffer * 0.9 -
            variability * 0.85 -
            traffic.intensity * 8 +
            getPriorityBias(request.priority, template.id)
        ),
        56,
        97
      );
      const riskLevel = probability >= 90 ? "낮음" : probability >= 78 ? "보통" : "높음";
      const walkingMinutes = deriveWalkingMinutes(template.walkingBase);
      const cost = Math.round(template.costBase + baseDuration * 18 * (template.id === "economy" ? 0.5 : 1.1));

      return {
        id: template.id,
        label: template.label,
        transportLabel: template.baseTransport[request.transport],
        duration,
        variability,
        departureAt: departureAt.toISOString(),
        arrivalAt: arrivalDate.toISOString(),
        probability,
        riskLevel,
        walkingMinutes,
        cost,
        tags: buildRouteTags(traffic, template.notes, request.priority),
        insight: buildInsightText(template.id, traffic, probability),
      };
    }).sort((a, b) => b.probability - a.probability);

    return {
      id: createId("plan"),
      request,
      traffic,
      routes,
      recommendedRouteId: routes[0].id,
      createdAt: new Date().toISOString(),
      summary: {
        departureAt: routes[0].departureAt,
        arrivalAt: routes[0].arrivalAt,
        probability: routes[0].probability,
        duration: routes[0].duration,
        routeLabel: routes[0].label,
      },
    };
  }

  function deriveTrafficProfile(arrivalDate) {
    const day = arrivalDate.getDay();
    const hour = arrivalDate.getHours();
    let intensity = 0.36;
    const events = [];

    if (hour >= 7 && hour < 10) {
      intensity += 0.32;
      events.push("출근 혼잡");
    } else if (hour >= 17 && hour < 20) {
      intensity += 0.34;
      events.push("퇴근 혼잡");
    } else if (hour >= 12 && hour < 14) {
      intensity += 0.08;
      events.push("점심 시간대");
    }

    if (day === 0 || day === 6) {
      intensity -= 0.1;
      events.push("주말 흐름");
    }

    const weatherSeed = (arrivalDate.getDate() + arrivalDate.getMonth() * 7 + hour) % 5;
    if (weatherSeed === 0) {
      intensity += 0.09;
      events.push("우천 가능성");
    }

    const incidentSeed = (arrivalDate.getDate() + hour + day) % 6;
    if (incidentSeed === 2) {
      intensity += 0.06;
      events.push("구간 정체");
    }

    return {
      intensity: clamp(Number(intensity.toFixed(2)), 0.2, 0.92),
      events,
    };
  }

  function deriveBaseDuration(origin, destination) {
    const hash = hashString(`${origin.toLowerCase()}::${destination.toLowerCase()}`);
    return 26 + (hash % 42) + ((origin.length + destination.length) % 10);
  }

  function getRiskFactor(mode) {
    if (mode === "conservative") {
      return 1.36;
    }
    if (mode === "aggressive") {
      return 0.86;
    }
    return 1.04;
  }

  function getPriorityBias(priority, routeId) {
    if (priority === "economy") {
      return routeId === "economy" ? 8 : -3;
    }
    if (priority === "balanced") {
      return routeId === "balanced" ? 6 : 0;
    }
    return routeId === "stable" ? 7 : routeId === "economy" ? -5 : 2;
  }

  function buildRouteTags(traffic, notes, priority) {
    const tags = [...notes];
    tags.push(priority === "economy" ? "비용 절감" : priority === "balanced" ? "균형 최적화" : "늦을 위험 최소화");
    if (traffic.events.length) {
      tags.push(traffic.events[0]);
    }
    return tags.slice(0, 4);
  }

  function buildInsightText(routeId, traffic, probability) {
    const eventText = traffic.events.length ? traffic.events.join(", ") : "큰 교통 변수 없음";
    if (routeId === "stable") {
      return `${eventText}을 감안해 환승 리스크를 낮춘 루트입니다. 정시 도착 확률 ${probability}%로 가장 안정적입니다.`;
    }
    if (routeId === "balanced") {
      return `${eventText}을 반영해 소요시간과 비용을 균형 있게 조정했습니다.`;
    }
    return `${eventText} 상황에서 가장 저렴한 선택지지만 변동성은 다소 큽니다.`;
  }

  function deriveWalkingMinutes(base) {
    if (appState.settings.walkingRange === "short") {
      return Math.max(3, base - 3);
    }
    if (appState.settings.walkingRange === "long") {
      return base + 4;
    }
    return base;
  }

  function renderAll() {
    renderHeroStats();
    renderFavorites();
    renderHomeSchedules();
    renderRouteSummary();
    renderRouteCards();
    renderTripState();
    renderTripUpdates();
    renderSchedules();
    populatePlaceOptions();
  }

  function renderHeroStats() {
    DOM.heroProbability.textContent = `${appState.lastPlan ? appState.lastPlan.summary.probability : 91}%`;
    DOM.heroSchedules.textContent = `${appState.schedules.length}개`;
  }

  function renderFavorites() {
    if (!appState.favorites.length) {
      DOM.favoritesList.innerHTML = '<div class="empty-state">저장된 즐겨찾기가 없습니다.</div>';
      return;
    }

    DOM.favoritesList.innerHTML = appState.favorites
      .map((place) => `<button class="chip" type="button" data-place="${escapeHtml(place)}">${escapeHtml(place)}</button>`)
      .join("");

    DOM.favoritesList.querySelectorAll(".chip").forEach((button) => {
      button.addEventListener("click", () => {
        const place = button.dataset.place;
        if (!DOM.destinationInput.value) {
          DOM.destinationInput.value = place;
        } else if (!DOM.originInput.value) {
          DOM.originInput.value = place;
        } else {
          DOM.destinationInput.value = place;
        }
        showToast(`${place}을(를) 입력했습니다.`);
      });
    });
  }

  function renderHomeSchedules() {
    const upcoming = getUpcomingSchedules().slice(0, 3);
    if (!upcoming.length) {
      DOM.homeScheduleList.innerHTML = '<div class="empty-state">등록된 일정이 없습니다.</div>';
      return;
    }

    DOM.homeScheduleList.innerHTML = upcoming
      .map((schedule) => {
        const recommendation = buildPlanFromSchedule(schedule);
        return `
          <article class="stack-item">
            <div>
              <h4>${escapeHtml(schedule.title)}</h4>
              <p>${escapeHtml(schedule.origin)} → ${escapeHtml(schedule.destination)}</p>
              <small>${formatDateTime(schedule.arrivalTime)} 도착 목표</small>
            </div>
            <div>
              <strong>${formatRelativeDeparture(recommendation.summary.departureAt)}</strong>
              <small>추천 출발</small>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderRouteSummary() {
    if (!appState.lastPlan) {
      DOM.routeSummary.className = "route-summary empty-state";
      DOM.routeSummary.textContent = "아직 계획된 이동이 없습니다. 홈에서 목적지와 도착 시간을 입력해 주세요.";
      return;
    }

    const selected = getSelectedRoute();
    DOM.routeSummary.className = "route-summary";
    DOM.routeSummary.innerHTML = `
      <div class="stack-item">
        <div>
          <h4>${escapeHtml(appState.lastPlan.request.title || "새 이동 계획")}</h4>
          <p>${escapeHtml(appState.lastPlan.request.origin)} → ${escapeHtml(appState.lastPlan.request.destination)}</p>
          <small>${formatDateTime(appState.lastPlan.request.arrivalTime)}까지 도착 목표</small>
        </div>
        <div>
          <strong>${formatRelativeDeparture(selected.departureAt)}</strong>
          <small>추천 출발 시점</small>
        </div>
      </div>
      <div class="summary-grid">
        <article class="summary-card">
          <span>정시 도착 확률</span>
          <strong>${selected.probability}%</strong>
        </article>
        <article class="summary-card">
          <span>예상 소요 시간</span>
          <strong>${selected.duration}분</strong>
        </article>
        <article class="summary-card">
          <span>현재 권장 루트</span>
          <strong>${escapeHtml(selected.transportLabel)}</strong>
        </article>
        <article class="summary-card">
          <span>실시간 변수</span>
          <strong>${appState.lastPlan.traffic.events[0] || "안정"}</strong>
        </article>
      </div>
    `;
  }

  function renderRouteCards() {
    if (!appState.lastPlan) {
      DOM.routeCards.innerHTML = "";
      return;
    }

    DOM.routeCards.innerHTML = appState.lastPlan.routes
      .map((route) => {
        const isRecommended = route.id === appState.selectedRouteId;
        const riskClass = route.riskLevel === "높음" ? "danger-text" : route.riskLevel === "보통" ? "warning-text" : "";

        return `
          <article class="route-card ${isRecommended ? "recommended" : ""}">
            <div>
              <h4>${escapeHtml(route.label)}</h4>
              <p>${escapeHtml(route.transportLabel)}</p>
            </div>
            <div class="route-meta">
              <div>
                <span>출발 권장</span>
                <strong>${formatTime(route.departureAt)}</strong>
              </div>
              <div>
                <span>예상 도착</span>
                <strong>${formatTime(route.arrivalAt)}</strong>
              </div>
              <div>
                <span>정시 확률</span>
                <strong>${route.probability}%</strong>
              </div>
              <div>
                <span>리스크</span>
                <strong class="${riskClass}">${route.riskLevel}</strong>
              </div>
              <div>
                <span>예상 비용</span>
                <strong>${route.cost.toLocaleString("ko-KR")}원</strong>
              </div>
              <div>
                <span>도보 구간</span>
                <strong>${route.walkingMinutes}분</strong>
              </div>
            </div>
            <div class="route-tags">
              ${route.tags.map((tag) => `<span class="route-tag">${escapeHtml(tag)}</span>`).join("")}
            </div>
            <p>${escapeHtml(route.insight)}</p>
            <button class="secondary-button route-select-btn" type="button" data-route-id="${route.id}">
              ${isRecommended ? "선택됨" : "이 루트 선택"}
            </button>
          </article>
        `;
      })
      .join("");

    DOM.routeCards.querySelectorAll(".route-select-btn").forEach((button) => {
      button.addEventListener("click", () => {
        appState.selectedRouteId = button.dataset.routeId;
        persistState();
        renderRouteSummary();
        renderRouteCards();
        renderTripState();
        scheduleDepartureAlert();
        showToast("선택한 경로를 기준으로 모니터링합니다.");
      });
    });
  }

  function renderTripState() {
    if (!appState.lastPlan || !getSelectedRoute()) {
      DOM.tripStatus.className = "trip-status empty-state";
      DOM.tripStatus.textContent = "선택된 경로가 없습니다. 경로 추천 화면에서 루트를 선택해 주세요.";
      return;
    }

    const route = getSelectedRoute();
    const liveTrip = appState.liveTrip;

    if (!liveTrip) {
      DOM.tripStatus.className = "trip-status";
      DOM.tripStatus.innerHTML = `
        <div class="trip-progress">
          <div class="trip-highlight-grid">
            <article class="trip-highlight">
              <span>현재 선택 루트</span>
              <strong>${escapeHtml(route.label)}</strong>
            </article>
            <article class="trip-highlight">
              <span>권장 출발</span>
              <strong>${formatRelativeDeparture(route.departureAt)}</strong>
            </article>
            <article class="trip-highlight">
              <span>정시 확률</span>
              <strong>${route.probability}%</strong>
            </article>
            <article class="trip-highlight">
              <span>현재 리스크</span>
              <strong>${route.riskLevel}</strong>
            </article>
          </div>
        </div>
      `;
      return;
    }

    const progressPercent = Math.round(liveTrip.progress * 100);
    const probability = clamp(route.probability - liveTrip.delayMinutes * 2 + liveTrip.savedMinutes, 38, 98);

    DOM.tripStatus.className = "trip-status";
    DOM.tripStatus.innerHTML = `
      <div class="trip-progress">
        <div class="trip-progress-ring" style="--progress: ${progressPercent}%;">
          <div class="trip-progress-inner">
            <div>
              <strong>${progressPercent}%</strong>
              <span>${getTripStatusText(liveTrip.status)}</span>
            </div>
          </div>
        </div>
        <div class="trip-highlight-grid">
          <article class="trip-highlight">
            <span>현재 ETA</span>
            <strong>${liveTrip.eta ? formatDateTime(liveTrip.eta) : "-"}</strong>
          </article>
          <article class="trip-highlight">
            <span>누적 지연</span>
            <strong>${liveTrip.delayMinutes}분</strong>
          </article>
          <article class="trip-highlight">
            <span>정시 확률</span>
            <strong>${probability}%</strong>
          </article>
          <article class="trip-highlight">
            <span>상황</span>
            <strong>${escapeHtml(liveTrip.currentMessage)}</strong>
          </article>
        </div>
      </div>
    `;
  }

  function renderTripUpdates() {
    const updates = appState.liveTrip?.updates || [];
    if (!updates.length) {
      DOM.tripUpdates.innerHTML = '<div class="empty-state">모니터링을 시작하면 실시간 업데이트가 표시됩니다.</div>';
      return;
    }

    DOM.tripUpdates.innerHTML = updates
      .slice()
      .reverse()
      .map(
        (entry) => `
          <article class="trip-log">
            <strong>${formatTime(entry.at)}</strong>
            <p>${escapeHtml(entry.message)}</p>
          </article>
        `
      )
      .join("");
  }

  function renderSchedules() {
    const schedules = getUpcomingSchedules();
    if (!schedules.length) {
      DOM.scheduleList.innerHTML = '<div class="empty-state">등록된 일정이 없습니다.</div>';
      return;
    }

    DOM.scheduleList.innerHTML = schedules
      .map((schedule) => {
        const previewPlan = buildPlanFromSchedule(schedule);
        const route = previewPlan.routes[0];
        return `
          <article class="stack-item">
            <div>
              <h4>${escapeHtml(schedule.title)}</h4>
              <p>${escapeHtml(schedule.origin)} → ${escapeHtml(schedule.destination)}</p>
              <small>${formatDateTime(schedule.arrivalTime)} 도착</small>
            </div>
            <div>
              <strong>${formatTime(route.departureAt)}</strong>
              <small>권장 출발, ${route.probability}% 정시 예상</small>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function handleSwapLocations() {
    const origin = DOM.originInput.value;
    DOM.originInput.value = DOM.destinationInput.value;
    DOM.destinationInput.value = origin;
  }

  function saveCurrentDestinationAsFavorite() {
    const destination = DOM.destinationInput.value.trim();
    if (!destination) {
      showToast("즐겨찾기로 저장할 목적지를 먼저 입력해 주세요.");
      return;
    }

    if (!appState.favorites.includes(destination)) {
      appState.favorites.unshift(destination);
      appState.favorites = appState.favorites.slice(0, 8);
      persistState();
      renderFavorites();
      populatePlaceOptions();
    }

    showToast(`${destination}을(를) 즐겨찾기에 저장했습니다.`);
  }

  function importNextScheduleIntoPlanner() {
    const next = getUpcomingSchedules()[0];
    if (!next) {
      showToast("불러올 일정이 없습니다.");
      return;
    }

    DOM.eventTitleInput.value = next.title;
    DOM.originInput.value = next.origin;
    DOM.destinationInput.value = next.destination;
    DOM.arrivalInput.value = next.arrivalTime;
    DOM.bufferInput.value = String(next.buffer);
    DOM.bufferOutput.textContent = `${next.buffer}분`;
    switchTab("home");
    showToast(`${next.title} 일정을 홈 화면으로 불러왔습니다.`);
  }

  function saveCurrentPlanAsSchedule() {
    if (!appState.lastPlan) {
      showToast("저장할 이동 계획이 없습니다.");
      return;
    }

    const { request } = appState.lastPlan;
    appState.schedules.push({
      id: createId("schedule"),
      title: request.title || `${request.destination} 이동`,
      origin: request.origin,
      destination: request.destination,
      arrivalTime: request.arrivalTime,
      buffer: request.buffer,
    });
    persistState();
    renderAll();
    showToast("현재 경로를 일정으로 저장했습니다.");
  }

  function handleScheduleSubmit(event) {
    event.preventDefault();

    const title = DOM.scheduleTitleInput.value.trim();
    const origin = DOM.scheduleOriginInput.value.trim();
    const destination = DOM.scheduleDestinationInput.value.trim();
    const arrivalTime = DOM.scheduleArrivalInput.value;
    const buffer = Number(DOM.scheduleBufferSelect.value);

    if (!title || !origin || !destination || !arrivalTime) {
      showToast("일정 정보를 모두 입력해 주세요.");
      return;
    }

    appState.schedules.push({
      id: createId("schedule"),
      title,
      origin,
      destination,
      arrivalTime,
      buffer,
    });
    persistState();
    renderAll();
    DOM.scheduleForm.reset();
    DOM.scheduleArrivalInput.value = toLocalInputValue(roundToFiveMinutes(addHours(new Date(), 6)));
    showToast("일정을 추가했습니다.");
  }

  function buildPlanFromSchedule(schedule) {
    return buildPlan({
      origin: schedule.origin,
      destination: schedule.destination,
      arrivalTime: schedule.arrivalTime,
      title: schedule.title,
      priority: "onTime",
      transport: "balanced",
      buffer: schedule.buffer,
    });
  }

  function getUpcomingSchedules() {
    return appState.schedules
      .filter((item) => new Date(item.arrivalTime) > new Date())
      .sort((a, b) => new Date(a.arrivalTime) - new Date(b.arrivalTime));
  }

  function startMonitoringTrip() {
    const route = getSelectedRoute();
    if (!route || !appState.lastPlan) {
      showToast("먼저 경로를 선택해 주세요.");
      return;
    }

    const now = new Date();
    const departureAt = new Date(route.departureAt);
    const waiting = now < departureAt;

    appState.liveTrip = {
      routeId: route.id,
      status: waiting ? "waiting" : "moving",
      startedAt: waiting ? null : now.toISOString(),
      waitUntil: waiting ? departureAt.toISOString() : null,
      plannedDuration: route.duration,
      progress: 0,
      delayMinutes: 0,
      savedMinutes: 0,
      eta: waiting ? route.arrivalAt : new Date(now.getTime() + route.duration * 60000).toISOString(),
      currentMessage: waiting ? "출발 대기 중" : "예정 경로 추적 중",
      updates: [
        {
          at: now.toISOString(),
          message: waiting
            ? `${formatRelativeDeparture(route.departureAt)}에 맞춰 출발 대기 중입니다.`
            : `실시간 모니터링을 시작했습니다. 현재 ETA는 ${formatTime(
                new Date(now.getTime() + route.duration * 60000).toISOString()
              )}입니다.`,
        },
      ],
    };

    persistState();
    clearTripTimers();
    tripTimer = window.setInterval(updateLiveTripProgress, TICK_INTERVAL_MS);
    incidentTimer = window.setInterval(simulateIncident, INCIDENT_CHECK_MS);
    updateLiveTripProgress();
    renderTripState();
    renderTripUpdates();
    switchTab("trip");
  }

  function updateLiveTripProgress() {
    const liveTrip = appState.liveTrip;
    if (!liveTrip || !appState.lastPlan) {
      return;
    }

    const route = getSelectedRoute();
    const now = new Date();

    if (liveTrip.status === "waiting") {
      const waitUntil = new Date(liveTrip.waitUntil);
      const minutesLeft = Math.max(0, Math.ceil((waitUntil - now) / 60000));
      liveTrip.currentMessage = minutesLeft > 0 ? `${minutesLeft}분 후 출발 예정` : "지금 출발하세요";
      liveTrip.eta = route.arrivalAt;
      if (now >= waitUntil) {
        liveTrip.status = "moving";
        liveTrip.startedAt = now.toISOString();
        liveTrip.waitUntil = null;
        liveTrip.currentMessage = "실시간 이동 추적 시작";
        liveTrip.updates.push({
          at: now.toISOString(),
          message: "권장 출발 시점입니다. 이동 추적을 시작합니다.",
        });
      }
    }

    if (liveTrip.status === "moving" && liveTrip.startedAt) {
      const elapsedMinutes = Math.max(0, (now - new Date(liveTrip.startedAt)) / 60000);
      const adjustedDuration = Math.max(8, liveTrip.plannedDuration + liveTrip.delayMinutes - liveTrip.savedMinutes);
      liveTrip.progress = clamp(elapsedMinutes / adjustedDuration, 0, 1);
      liveTrip.eta = new Date(new Date(liveTrip.startedAt).getTime() + adjustedDuration * 60000).toISOString();
      liveTrip.currentMessage = liveTrip.delayMinutes > 0 ? "지연 감시 중" : "정시 흐름 유지";

      if (liveTrip.progress >= 1) {
        liveTrip.progress = 1;
        liveTrip.status = "arrived";
        liveTrip.currentMessage = "도착 완료";
        liveTrip.updates.push({
          at: now.toISOString(),
          message: `목적지에 도착했습니다. 최종 지연은 ${liveTrip.delayMinutes}분입니다.`,
        });
        clearTripTimers();
      }
    }

    persistState();
    renderTripState();
    renderTripUpdates();
  }

  function simulateIncident() {
    const liveTrip = appState.liveTrip;
    if (!liveTrip || liveTrip.status === "arrived") {
      if (!appState.lastPlan) {
        showToast("먼저 이동 계획을 만들어 주세요.");
      }
      return;
    }

    const route = getSelectedRoute();
    const now = new Date();
    const incidentScore = hashString(`${now.toISOString()}::${route.id}`) % 10;
    let message = "";

    if (incidentScore < 4) {
      const delayChange = 3 + (incidentScore % 4);
      liveTrip.delayMinutes += delayChange;
      message = `정체 감지: 현재 경로 기준 ETA가 ${delayChange}분 늘어났습니다.`;
    } else if (incidentScore < 7) {
      const savedMinutes = 2 + (incidentScore % 3);
      liveTrip.savedMinutes += savedMinutes;
      liveTrip.delayMinutes = Math.max(0, liveTrip.delayMinutes - 1);
      message = `대체 동선 발견: 우회 시 ${savedMinutes}분 절약 가능합니다.`;
    } else {
      message = "현재 흐름이 안정적입니다. 기존 경로를 유지해도 됩니다.";
    }

    liveTrip.currentMessage = message;
    liveTrip.updates.push({
      at: now.toISOString(),
      message,
    });

    persistState();
    renderTripState();
    renderTripUpdates();
    showToast("실시간 재탐색 결과를 반영했습니다.");
  }

  function resetLiveTrip(silent) {
    appState.liveTrip = null;
    clearTripTimers();
    persistState();
    renderTripState();
    renderTripUpdates();
    if (!silent) {
      showToast("이동 모니터링을 종료했습니다.");
    }
  }

  function clearTripTimers() {
    if (tripTimer) {
      window.clearInterval(tripTimer);
      tripTimer = null;
    }
    if (incidentTimer) {
      window.clearInterval(incidentTimer);
      incidentTimer = null;
    }
  }

  function scheduleDepartureAlert() {
    if (notificationTimer) {
      window.clearTimeout(notificationTimer);
      notificationTimer = null;
    }

    if (!appState.settings.notifications || !appState.lastPlan) {
      return;
    }

    const route = getSelectedRoute();
    if (!route) {
      return;
    }

    const delay = new Date(route.departureAt) - new Date();
    if (delay <= 0) {
      return;
    }

    notificationTimer = window.setTimeout(() => {
      if (window.Notification && Notification.permission === "granted") {
        new Notification("딱도착 출발 알림", {
          body: `${appState.lastPlan.request.destination} 일정에 맞춰 지금 출발할 시간입니다.`,
        });
      } else {
        showToast("출발할 시간입니다.");
      }
    }, delay);
  }

  function requestBrowserNotificationPermission() {
    if (!window.Notification || Notification.permission === "granted") {
      return;
    }

    Notification.requestPermission().then((permission) => {
      if (permission !== "granted") {
        appState.settings.notifications = false;
        DOM.notificationsInput.checked = false;
        persistState();
        showToast("브라우저 알림 권한이 없어 화면 내 알림만 사용합니다.");
      } else {
        scheduleDepartureAlert();
      }
    });
  }

  function rerunPlanIfPossible() {
    if (!appState.lastPlan) {
      return;
    }

    appState.lastPlan = buildPlan(appState.lastPlan.request);
    if (!appState.lastPlan.routes.some((route) => route.id === appState.selectedRouteId)) {
      appState.selectedRouteId = appState.lastPlan.recommendedRouteId;
    }
    persistState();
    renderAll();
  }

  function getSelectedRoute() {
    if (!appState.lastPlan) {
      return null;
    }
    return appState.lastPlan.routes.find((route) => route.id === appState.selectedRouteId) || appState.lastPlan.routes[0] || null;
  }

  function syncClock() {
    DOM.liveClock.textContent = new Intl.DateTimeFormat("ko-KR", {
      month: "long",
      day: "numeric",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date());
  }

  function showToast(message) {
    DOM.toast.textContent = message;
    DOM.toast.classList.add("visible");
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      DOM.toast.classList.remove("visible");
    }, 2600);
  }

  function loadState() {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (!stored) {
        return cloneDefaultState();
      }
      return mergeDeep(cloneDefaultState(), JSON.parse(stored));
    } catch (error) {
      console.error("Failed to load state", error);
      return cloneDefaultState();
    }
  }

  function cloneDefaultState() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function persistState() {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  }

  function mergeDeep(target, source) {
    Object.keys(source || {}).forEach((key) => {
      if (source[key] && typeof source[key] === "object" && !Array.isArray(source[key])) {
        if (!target[key] || typeof target[key] !== "object") {
          target[key] = {};
        }
        mergeDeep(target[key], source[key]);
      } else {
        target[key] = source[key];
      }
    });
    return target;
  }

  function addHours(date, hours) {
    return new Date(date.getTime() + hours * 60 * 60 * 1000);
  }

  function roundToFiveMinutes(date) {
    const rounded = new Date(date);
    rounded.setMinutes(Math.ceil(rounded.getMinutes() / 5) * 5, 0, 0);
    return rounded;
  }

  function toLocalInputValue(date) {
    const instance = new Date(date);
    const offset = instance.getTimezoneOffset();
    const local = new Date(instance.getTime() - offset * 60000);
    return local.toISOString().slice(0, 16);
  }

  function formatDateTime(value) {
    return new Intl.DateTimeFormat("ko-KR", {
      month: "numeric",
      day: "numeric",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  }

  function formatTime(value) {
    return new Intl.DateTimeFormat("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  }

  function formatRelativeDeparture(value) {
    const diffMinutes = Math.round((new Date(value) - new Date()) / 60000);
    if (diffMinutes > 0) {
      return `${diffMinutes}분 후 출발`;
    }
    if (diffMinutes > -5) {
      return "지금 출발";
    }
    return `${Math.abs(diffMinutes)}분 늦음`;
  }

  function hashString(value) {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(index);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  function createId(prefix) {
    return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function getTripStatusText(status) {
    if (status === "waiting") {
      return "출발 대기";
    }
    if (status === "moving") {
      return "이동 중";
    }
    if (status === "arrived") {
      return "도착";
    }
    return "대기";
  }
})();
