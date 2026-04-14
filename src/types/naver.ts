export type Coordinate = {
  latitude: number;
  longitude: number;
};

export type AddressCandidate = {
  id: string;
  title: string;
  subtitle: string;
  roadAddress?: string;
  jibunAddress?: string;
  coordinate: Coordinate;
};

export type RouteOptionKey = "traoptimal" | "trafast" | "traavoidtoll";

export type RouteGuideStep = {
  type: number;
  distance: number;
  duration: number;
  instructions: string;
};

export type RouteSection = {
  name: string;
  distance: number;
  congestion: number;
  speed: number;
};

export type RoutePlan = {
  id: string;
  option: RouteOptionKey;
  title: string;
  subtitle: string;
  durationMs: number;
  distanceM: number;
  tollFare: number;
  fuelPrice: number;
  taxiFare: number;
  departureAt: string;
  arrivalAt: string;
  onTimeProbability: number;
  congestionScore: number;
  tags: string[];
  path: Coordinate[];
  guide: RouteGuideStep[];
  section: RouteSection[];
};

export type TripPlan = {
  origin: AddressCandidate;
  destination: AddressCandidate;
  requestedArrivalAt: string;
  bufferMinutes: number;
  routes: RoutePlan[];
  recommendedRouteId: string;
  createdAt: string;
};

export type TravelPriority = "onTime" | "balanced" | "economy";

export type SavedSchedule = {
  id: string;
  title: string;
  origin: AddressCandidate;
  destination: AddressCandidate;
  arrivalAt: string;
  bufferMinutes: number;
};
