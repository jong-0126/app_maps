import type { AddressCandidate, Coordinate, RoutePlan, SavedSchedule } from "../types/naver";

export function formatTime(isoString: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoString));
}

export function formatDateTime(isoString: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoString));
}

export function formatDuration(durationMs: number) {
  const totalMinutes = Math.round(durationMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes}분`;
  }

  return `${hours}시간 ${minutes}분`;
}

export function formatDistance(distanceM: number) {
  if (distanceM >= 1000) {
    return `${(distanceM / 1000).toFixed(1)}km`;
  }

  return `${distanceM}m`;
}

export function toDateInputValue(isoString: string) {
  const target = new Date(isoString);
  const offset = target.getTimezoneOffset();
  return new Date(target.getTime() - offset * 60000).toISOString().slice(0, 16);
}

export function fromDateInputValue(value: string) {
  return new Date(value).toISOString();
}

export function relativeDepartureLabel(isoString: string) {
  const diffMinutes = Math.round((new Date(isoString).getTime() - Date.now()) / 60000);
  if (diffMinutes > 0) {
    return `${diffMinutes}분 후 출발`;
  }
  if (diffMinutes > -5) {
    return "지금 출발";
  }
  return `${Math.abs(diffMinutes)}분 지연`;
}

export function buildRegion(
  route: RoutePlan | null,
  origin?: AddressCandidate | null,
  destination?: AddressCandidate | null
) {
  const points: Coordinate[] = [];

  if (route?.path?.length) {
    points.push(...route.path);
  } else {
    if (origin?.coordinate) {
      points.push(origin.coordinate);
    }
    if (destination?.coordinate) {
      points.push(destination.coordinate);
    }
  }

  if (!points.length) {
    return {
      latitude: 37.5665,
      longitude: 126.978,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    };
  }

  const lats = points.map((point) => point.latitude);
  const lngs = points.map((point) => point.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.02, (maxLat - minLat) * 1.5),
    longitudeDelta: Math.max(0.02, (maxLng - minLng) * 1.5),
  };
}

export function buildCurrentLocationCandidate(coordinate: Coordinate): AddressCandidate {
  return {
    id: "current-location",
    title: "현재 위치",
    subtitle: "기기 GPS 기준",
    coordinate,
  };
}

export function scheduleSummary(schedule: SavedSchedule) {
  return `${schedule.origin.title} → ${schedule.destination.title}`;
}
