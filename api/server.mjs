import "dotenv/config";
import http from "node:http";

const PORT = Number(process.env.API_PORT || 8787);
const API_KEY_ID = process.env.NAVER_MAP_API_KEY_ID;
const API_KEY = process.env.NAVER_MAP_API_KEY;

const optionMetadata = {
  traoptimal: {
    title: "정시 우선 루트",
    subtitle: "실시간 최적 경로 기반으로 정시성을 우선합니다.",
  },
  trafast: {
    title: "가장 빠른 루트",
    subtitle: "실시간 빠른 길 기준으로 소요 시간을 최소화합니다.",
  },
  traavoidtoll: {
    title: "통행료 절약 루트",
    subtitle: "톨게이트 비용을 줄이는 경로를 우선합니다.",
  },
};

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  response.end(JSON.stringify(data));
}

function sendError(response, statusCode, message) {
  sendJson(response, statusCode, {
    ok: false,
    error: message,
  });
}

function ensureConfigured() {
  return Boolean(API_KEY_ID && API_KEY);
}

function buildHeaders() {
  return {
    Accept: "application/json",
    "x-ncp-apigw-api-key-id": API_KEY_ID,
    "x-ncp-apigw-api-key": API_KEY,
  };
}

function averageCongestion(section = []) {
  if (!section.length) {
    return 1;
  }

  const totals = section.reduce(
    (accumulator, current) => {
      const distance = Number(current.distance || 0);
      const congestion = Number(current.congestion || 1);
      accumulator.distance += distance;
      accumulator.weighted += distance * congestion;
      return accumulator;
    },
    { distance: 0, weighted: 0 }
  );

  if (!totals.distance) {
    return 1;
  }

  return Number((totals.weighted / totals.distance).toFixed(2));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function calculateProbability(routeOption, congestionScore, bufferMinutes, guideCount, priority) {
  const optionBias =
    routeOption === "traoptimal" ? 8 : routeOption === "trafast" ? 2 : -1;
  const priorityBias =
    priority === "economy"
      ? routeOption === "traavoidtoll"
        ? 8
        : -2
      : priority === "balanced"
        ? routeOption === "traoptimal"
          ? 4
          : 1
        : routeOption === "traoptimal"
          ? 6
          : routeOption === "trafast"
            ? 1
            : -3;

  return clamp(
    Math.round(
      76 +
        optionBias +
        priorityBias +
        bufferMinutes * 0.95 -
        congestionScore * 7 -
        Math.min(guideCount, 10) * 0.8
    ),
    48,
    98
  );
}

function buildTags(routeOption, congestionScore) {
  const tags = [];

  if (routeOption === "traoptimal") {
    tags.push("정시성 우선");
  } else if (routeOption === "trafast") {
    tags.push("가장 빠른 경로");
  } else {
    tags.push("통행료 절감");
  }

  if (congestionScore >= 2.2) {
    tags.push("혼잡 주의");
  } else if (congestionScore >= 1.4) {
    tags.push("보통 혼잡");
  } else {
    tags.push("교통 흐름 양호");
  }

  return tags;
}

function normalizeRoute(option, route, arrivalAt, bufferMinutes, priority) {
  const summary = route.summary ?? {};
  const guide = Array.isArray(route.guide) ? route.guide : [];
  const section = Array.isArray(route.section) ? route.section : [];
  const congestionScore = averageCongestion(section);
  const durationMs = Number(summary.duration || 0);
  const departurePaddingMs =
    (bufferMinutes + 4 + congestionScore * 3 + Math.min(guide.length, 12) * 0.4) *
    60000;
  const departureAt = new Date(new Date(arrivalAt).getTime() - durationMs - departurePaddingMs);
  const normalizedPath = Array.isArray(route.path)
    ? route.path
        .map((point) => ({
          longitude: Number(point[0]),
          latitude: Number(point[1]),
        }))
        .filter((point) => !Number.isNaN(point.latitude) && !Number.isNaN(point.longitude))
    : [];
  const metadata = optionMetadata[option] ?? optionMetadata.traoptimal;

  return {
    id: `${option}-${summary.distance || 0}-${summary.duration || 0}`,
    option,
    title: metadata.title,
    subtitle: metadata.subtitle,
    durationMs,
    distanceM: Number(summary.distance || 0),
    tollFare: Number(summary.tollFare || 0),
    fuelPrice: Number(summary.fuelPrice || 0),
    taxiFare: Number(summary.taxiFare || 0),
    departureAt: departureAt.toISOString(),
    arrivalAt,
    onTimeProbability: calculateProbability(
      option,
      congestionScore,
      bufferMinutes,
      guide.length,
      priority
    ),
    congestionScore,
    tags: buildTags(option, congestionScore),
    path: normalizedPath,
    guide: guide.map((item) => ({
      type: Number(item.type || 0),
      distance: Number(item.distance || 0),
      duration: Number(item.duration || 0),
      instructions: String(item.instructions || "안내 없음"),
    })),
    section: section.map((item) => ({
      name: String(item.name || "도로"),
      distance: Number(item.distance || 0),
      congestion: Number(item.congestion || 0),
      speed: Number(item.speed || 0),
    })),
  };
}

function chooseRecommendedRoute(routes, priority) {
  return routes
    .map((route) => ({
      route,
      score:
        route.onTimeProbability +
        (priority === "economy" ? -route.tollFare / 1200 : 0) +
        (priority === "balanced" ? -route.durationMs / 1800000 : 0),
    }))
    .sort((left, right) => right.score - left.score)[0]?.route;
}

async function fetchNaver(url) {
  const response = await fetch(url, {
    headers: buildHeaders(),
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(
      payload.message || payload.errorMessage || "네이버 API 호출에 실패했습니다."
    );
  }

  return payload;
}

async function handleGeocode(requestUrl, response) {
  const query = requestUrl.searchParams.get("query");
  if (!query) {
    sendError(response, 400, "query 파라미터가 필요합니다.");
    return;
  }

  const target = new URL("https://naveropenapi.apigw.ntruss.com/map-geocode/v2/geocode");
  target.searchParams.set("query", query);
  target.searchParams.set("count", "5");
  target.searchParams.set("language", "kor");

  const payload = await fetchNaver(target);
  const results = Array.isArray(payload.addresses)
    ? payload.addresses.map((address, index) => ({
        id: `${address.x}-${address.y}-${index}`,
        title: address.roadAddress || address.jibunAddress || query,
        subtitle:
          address.jibunAddress || address.roadAddress || `${address.x}, ${address.y}`,
        roadAddress: address.roadAddress,
        jibunAddress: address.jibunAddress,
        coordinate: {
          longitude: Number(address.x),
          latitude: Number(address.y),
        },
      }))
    : [];

  sendJson(response, 200, {
    ok: true,
    data: results,
  });
}

async function handleDrivePlan(requestUrl, response) {
  const startLng = requestUrl.searchParams.get("startLng");
  const startLat = requestUrl.searchParams.get("startLat");
  const goalLng = requestUrl.searchParams.get("goalLng");
  const goalLat = requestUrl.searchParams.get("goalLat");
  const arrivalAt = requestUrl.searchParams.get("arrivalAt");
  const bufferMinutes = Number(requestUrl.searchParams.get("bufferMinutes") || 10);
  const priority = requestUrl.searchParams.get("priority") || "onTime";
  const originTitle = requestUrl.searchParams.get("originTitle") || "출발지";
  const destinationTitle =
    requestUrl.searchParams.get("destinationTitle") || "목적지";

  if (!startLng || !startLat || !goalLng || !goalLat || !arrivalAt) {
    sendError(response, 400, "길찾기에 필요한 좌표와 도착 시간이 부족합니다.");
    return;
  }

  const target = new URL("https://naveropenapi.apigw.ntruss.com/map-direction-15/v1/driving");
  target.searchParams.set("start", `${startLng},${startLat}`);
  target.searchParams.set("goal", `${goalLng},${goalLat}`);
  target.searchParams.set("option", "traoptimal:trafast:traavoidtoll");

  const payload = await fetchNaver(target);
  const rawRouteGroup = payload.route ?? {};
  const routes = Object.keys(optionMetadata)
    .flatMap((option) =>
      Array.isArray(rawRouteGroup[option])
        ? rawRouteGroup[option].map((route) =>
            normalizeRoute(option, route, arrivalAt, bufferMinutes, priority)
          )
        : []
    )
    .sort((left, right) => right.onTimeProbability - left.onTimeProbability);

  const recommendedRoute = chooseRecommendedRoute(routes, priority);

  sendJson(response, 200, {
    ok: true,
    data: {
      origin: {
        id: `origin-${startLng}-${startLat}`,
        title: originTitle,
        subtitle: `${startLat}, ${startLng}`,
        coordinate: {
          latitude: Number(startLat),
          longitude: Number(startLng),
        },
      },
      destination: {
        id: `goal-${goalLng}-${goalLat}`,
        title: destinationTitle,
        subtitle: `${goalLat}, ${goalLng}`,
        coordinate: {
          latitude: Number(goalLat),
          longitude: Number(goalLng),
        },
      },
      requestedArrivalAt: arrivalAt,
      bufferMinutes,
      routes,
      recommendedRouteId: recommendedRoute?.id || routes[0]?.id || null,
      createdAt: new Date().toISOString(),
    },
  });
}

const server = http.createServer(async (request, response) => {
  if (request.method === "OPTIONS") {
    sendJson(response, 200, {
      ok: true,
    });
    return;
  }

  const requestUrl = new URL(request.url || "/", `http://${request.headers.host}`);

  if (requestUrl.pathname === "/health") {
    sendJson(response, 200, {
      ok: true,
      data: {
        configured: ensureConfigured(),
        service: "ddak-arrival-naver-proxy",
      },
    });
    return;
  }

  if (!ensureConfigured()) {
    sendError(
      response,
      500,
      "NAVER_MAP_API_KEY_ID 와 NAVER_MAP_API_KEY 를 .env 에 설정해 주세요."
    );
    return;
  }

  try {
    if (requestUrl.pathname === "/api/geocode") {
      await handleGeocode(requestUrl, response);
      return;
    }

    if (requestUrl.pathname === "/api/drive-plan") {
      await handleDrivePlan(requestUrl, response);
      return;
    }

    sendError(response, 404, "요청한 경로를 찾을 수 없습니다.");
  } catch (error) {
    sendError(
      response,
      500,
      error instanceof Error ? error.message : "서버 처리 중 오류가 발생했습니다."
    );
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`딱도착 Naver proxy running on http://0.0.0.0:${PORT}`);
});
