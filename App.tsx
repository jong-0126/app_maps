import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import {
  NaverMapMarkerOverlay,
  NaverMapPolylineOverlay,
  NaverMapView,
} from "@mj-studio/react-native-naver-map";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import { type ReactNode, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { presetPlaces, presetSchedules } from "./src/data/presets";
import {
  checkApiHealth,
  createSavedSchedule,
  requestDrivePlan,
  searchAddress,
} from "./src/lib/naverApi";
import {
  buildCurrentLocationCandidate,
  buildRegion,
  formatDateTime,
  formatDistance,
  formatDuration,
  formatTime,
  relativeDepartureLabel,
  scheduleSummary,
} from "./src/utils/planner";
import type {
  AddressCandidate,
  SavedSchedule,
  TravelPriority,
  TripPlan,
} from "./src/types/naver";

const FAVORITES_KEY = "ddak-arrival:favorites";
const SCHEDULES_KEY = "ddak-arrival:schedules";

type SearchTarget = "origin" | "destination";
type AppTab = "plan" | "routes" | "live" | "settings";

const priorityOptions: Array<{ value: TravelPriority; label: string }> = [
  { value: "onTime", label: "정시 우선" },
  { value: "balanced", label: "균형형" },
  { value: "economy", label: "비용 절약" },
];

const bufferOptions = [5, 10, 15, 20, 30];
const tabOptions: Array<{ key: AppTab; label: string }> = [
  { key: "plan", label: "계획" },
  { key: "routes", label: "경로" },
  { key: "live", label: "이동 중" },
  { key: "settings", label: "설정" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("plan");
  const [originQuery, setOriginQuery] = useState("");
  const [destinationQuery, setDestinationQuery] = useState("");
  const [originResults, setOriginResults] = useState<AddressCandidate[]>([]);
  const [destinationResults, setDestinationResults] = useState<AddressCandidate[]>([]);
  const [selectedOrigin, setSelectedOrigin] = useState<AddressCandidate | null>(
    presetPlaces[1]
  );
  const [selectedDestination, setSelectedDestination] =
    useState<AddressCandidate | null>(presetPlaces[2]);
  const [arrivalAt, setArrivalAt] = useState(
    new Date(Date.now() + 1000 * 60 * 60 * 2)
  );
  const [bufferMinutes, setBufferMinutes] = useState(10);
  const [priority, setPriority] = useState<TravelPriority>("onTime");
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [favorites, setFavorites] = useState<AddressCandidate[]>(presetPlaces);
  const [schedules, setSchedules] = useState<SavedSchedule[]>(presetSchedules);
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [currentLocation, setCurrentLocation] = useState<AddressCandidate | null>(
    null
  );
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);
  const [searchingTarget, setSearchingTarget] = useState<SearchTarget | null>(null);
  const [planning, setPlanning] = useState(false);
  const [healthLoading, setHealthLoading] = useState(false);

  const selectedRoute =
    plan?.routes.find((route) => route.id === selectedRouteId) || plan?.routes[0] || null;

  useEffect(() => {
    void hydrateLocalState();
    void refreshApiHealth();
    void bootstrapLocation();
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    void AsyncStorage.setItem(SCHEDULES_KEY, JSON.stringify(schedules));
  }, [schedules]);

  async function hydrateLocalState() {
    try {
      const [savedFavorites, savedSchedules] = await Promise.all([
        AsyncStorage.getItem(FAVORITES_KEY),
        AsyncStorage.getItem(SCHEDULES_KEY),
      ]);

      if (savedFavorites) {
        setFavorites(JSON.parse(savedFavorites) as AddressCandidate[]);
      }

      if (savedSchedules) {
        setSchedules(JSON.parse(savedSchedules) as SavedSchedule[]);
      }
    } catch (error) {
      console.warn("Failed to restore local state", error);
    }
  }

  async function refreshApiHealth() {
    setHealthLoading(true);
    try {
      const health = await checkApiHealth();
      setApiConfigured(health.configured);
    } catch {
      setApiConfigured(false);
    } finally {
      setHealthLoading(false);
    }
  }

  async function bootstrapLocation() {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      setCurrentLocation(
        buildCurrentLocationCandidate({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        })
      );
    } catch (error) {
      console.warn("Failed to read current location", error);
    }
  }

  async function handleSearch(target: SearchTarget) {
    const query = target === "origin" ? originQuery : destinationQuery;
    if (!query.trim()) {
      Alert.alert("주소를 입력해 주세요.");
      return;
    }

    setSearchingTarget(target);
    try {
      const results = await searchAddress(query);
      if (target === "origin") {
        setOriginResults(results);
      } else {
        setDestinationResults(results);
      }
    } catch (error) {
      Alert.alert(
        "주소 검색 실패",
        error instanceof Error ? error.message : "주소 검색 중 오류가 발생했습니다."
      );
    } finally {
      setSearchingTarget(null);
    }
  }

  function handleSelectCandidate(target: SearchTarget, candidate: AddressCandidate) {
    if (target === "origin") {
      setSelectedOrigin(candidate);
      setOriginQuery(candidate.title);
      setOriginResults([]);
      return;
    }

    setSelectedDestination(candidate);
    setDestinationQuery(candidate.title);
    setDestinationResults([]);
  }

  function handleUseCurrentLocation() {
    if (!currentLocation) {
      Alert.alert(
        "현재 위치를 아직 읽지 못했습니다.",
        "위치 권한을 허용했는지 확인한 뒤 다시 시도해 주세요."
      );
      return;
    }

    setSelectedOrigin(currentLocation);
    setOriginQuery(currentLocation.title);
    setOriginResults([]);
  }

  async function handlePlanRoute() {
    if (!selectedOrigin || !selectedDestination) {
      Alert.alert("출발지와 목적지를 모두 선택해 주세요.");
      return;
    }

    setPlanning(true);
    try {
      const nextPlan = await requestDrivePlan({
        origin: selectedOrigin,
        destination: selectedDestination,
        arrivalAt: arrivalAt.toISOString(),
        bufferMinutes,
        priority,
      });
      setPlan(nextPlan);
      setSelectedRouteId(nextPlan.recommendedRouteId);
      setActiveTab("routes");
    } catch (error) {
      Alert.alert(
        "경로 계산 실패",
        error instanceof Error ? error.message : "네이버 길찾기 호출에 실패했습니다."
      );
    } finally {
      setPlanning(false);
    }
  }

  async function handleRefreshPlan() {
    await handlePlanRoute();
  }

  function handleSaveFavorite(candidate: AddressCandidate | null) {
    if (!candidate || favorites.some((item) => item.id === candidate.id)) {
      return;
    }

    setFavorites((prev) => [candidate, ...prev].slice(0, 8));
  }

  function handleSaveSchedule() {
    if (!plan) {
      Alert.alert("저장할 계획이 없습니다.");
      return;
    }

    const schedule = createSavedSchedule({
      title: `${plan.destination.title} 이동`,
      origin: plan.origin,
      destination: plan.destination,
      arrivalAt: plan.requestedArrivalAt,
      bufferMinutes: plan.bufferMinutes,
    });

    setSchedules((prev) => [schedule, ...prev]);
    Alert.alert("일정 저장 완료", "현재 이동 계획을 일정으로 저장했습니다.");
  }

  function handleOpenSchedule(schedule: SavedSchedule) {
    setSelectedOrigin(schedule.origin);
    setOriginQuery(schedule.origin.title);
    setSelectedDestination(schedule.destination);
    setDestinationQuery(schedule.destination.title);
    setArrivalAt(new Date(schedule.arrivalAt));
    setBufferMinutes(schedule.bufferMinutes);
    setActiveTab("plan");
  }

  function handleDateChange(
    _event: DateTimePickerEvent,
    selectedDate?: Date
  ) {
    if (Platform.OS !== "ios") {
      setShowDatePicker(false);
    }

    if (selectedDate) {
      setArrivalAt(selectedDate);
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.container}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View>
                  <Text style={styles.heroEyebrow}>Arrival-first navigation</Text>
                  <Text style={styles.heroTitle}>딱도착</Text>
                  <Text style={styles.heroCopy}>
                    네이버 지도 기반으로 실제 주소 검색과 자동차 길찾기를 붙인
                    React Native MVP입니다.
                  </Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>정시 확률</Text>
                  <Text style={styles.metricValue}>
                    {selectedRoute ? `${selectedRoute.onTimeProbability}%` : "--"}
                  </Text>
                </View>
              </View>

              <View style={styles.heroPills}>
                <Pill text="도착 시간 중심" />
                <Pill text="실제 네이버 지도" />
                <Pill text="실시간 재조회" />
                <Pill text="BFF 보안 구조" />
              </View>
            </View>

            <View style={styles.tabRow}>
              {tabOptions.map((tab) => (
                <Pressable
                  key={tab.key}
                  onPress={() => setActiveTab(tab.key)}
                  style={[
                    styles.tabButton,
                    activeTab === tab.key && styles.tabButtonActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.tabButtonText,
                      activeTab === tab.key && styles.tabButtonTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {activeTab === "plan" && (
              <>
                <SectionCard
                  eyebrow="Plan"
                  title="도착 시간 기준 경로 만들기"
                  action={
                    <Pressable
                      onPress={handleUseCurrentLocation}
                      style={styles.ghostButton}
                    >
                      <Text style={styles.ghostButtonText}>현재 위치 사용</Text>
                    </Pressable>
                  }
                >
                  <AddressSearchField
                    label="출발지"
                    query={originQuery}
                    onChangeText={setOriginQuery}
                    onSearch={() => handleSearch("origin")}
                    loading={searchingTarget === "origin"}
                    results={originResults}
                    selected={selectedOrigin}
                    onSelect={(candidate) => handleSelectCandidate("origin", candidate)}
                  />

                  <AddressSearchField
                    label="목적지"
                    query={destinationQuery}
                    onChangeText={setDestinationQuery}
                    onSearch={() => handleSearch("destination")}
                    loading={searchingTarget === "destination"}
                    results={destinationResults}
                    selected={selectedDestination}
                    onSelect={(candidate) =>
                      handleSelectCandidate("destination", candidate)
                    }
                  />

                  <Text style={styles.fieldLabel}>도착 희망 시각</Text>
                  <Pressable
                    style={styles.dateButton}
                    onPress={() => setShowDatePicker(true)}
                  >
                    <Text style={styles.dateButtonText}>
                      {formatDateTime(arrivalAt.toISOString())}
                    </Text>
                  </Pressable>
                  {showDatePicker && (
                    <DateTimePicker
                      mode="datetime"
                      value={arrivalAt}
                      is24Hour
                      minuteInterval={5}
                      display={Platform.OS === "ios" ? "inline" : "default"}
                      onChange={handleDateChange}
                    />
                  )}

                  <Text style={styles.fieldLabel}>이동 성향</Text>
                  <View style={styles.optionRow}>
                    {priorityOptions.map((option) => (
                      <ChipButton
                        key={option.value}
                        label={option.label}
                        active={priority === option.value}
                        onPress={() => setPriority(option.value)}
                      />
                    ))}
                  </View>

                  <Text style={styles.fieldLabel}>여유 시간</Text>
                  <View style={styles.optionRow}>
                    {bufferOptions.map((value) => (
                      <ChipButton
                        key={value}
                        label={`${value}분`}
                        active={bufferMinutes === value}
                        onPress={() => setBufferMinutes(value)}
                      />
                    ))}
                  </View>

                  <View style={styles.primaryActionRow}>
                    <Pressable
                      onPress={handlePlanRoute}
                      style={styles.primaryButton}
                      disabled={planning}
                    >
                      {planning ? (
                        <ActivityIndicator color="#fffdf8" />
                      ) : (
                        <Text style={styles.primaryButtonText}>경로 계산하기</Text>
                      )}
                    </Pressable>
                    <Pressable
                      onPress={() => handleSaveFavorite(selectedDestination)}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryButtonText}>목적지 즐겨찾기</Text>
                    </Pressable>
                  </View>
                </SectionCard>

                <SectionCard eyebrow="Favorites" title="빠른 장소 선택">
                  <View style={styles.optionRow}>
                    {favorites.map((candidate) => (
                      <ChipButton
                        key={candidate.id}
                        label={candidate.title}
                        active={selectedDestination?.id === candidate.id}
                        onPress={() => {
                          setSelectedDestination(candidate);
                          setDestinationQuery(candidate.title);
                        }}
                      />
                    ))}
                  </View>
                </SectionCard>

                <SectionCard eyebrow="Schedule" title="다가오는 일정">
                  {schedules.map((schedule) => (
                    <Pressable
                      key={schedule.id}
                      style={styles.scheduleRow}
                      onPress={() => handleOpenSchedule(schedule)}
                    >
                      <View style={styles.scheduleTextWrap}>
                        <Text style={styles.scheduleTitle}>{schedule.title}</Text>
                        <Text style={styles.scheduleSubtitle}>
                          {scheduleSummary(schedule)}
                        </Text>
                      </View>
                      <Text style={styles.scheduleTime}>
                        {formatDateTime(schedule.arrivalAt)}
                      </Text>
                    </Pressable>
                  ))}
                </SectionCard>
              </>
            )}

            {activeTab === "routes" && (
              <>
                <SectionCard
                  eyebrow="Map"
                  title="실제 네이버 지도 경로"
                  action={
                    <Pressable onPress={handleRefreshPlan} style={styles.ghostButton}>
                      <Text style={styles.ghostButtonText}>실시간 재조회</Text>
                    </Pressable>
                  }
                >
                  <View style={styles.mapShell}>
                    <NaverMapView
                      key={selectedRoute?.id ?? "default-map"}
                      style={styles.map}
                      mapType="Basic"
                      isShowLocationButton
                      layerGroups={{
                        BUILDING: true,
                        TRAFFIC: true,
                        TRANSIT: false,
                        BICYCLE: false,
                        MOUNTAIN: false,
                        CADASTRAL: false,
                      }}
                      initialRegion={buildRegion(
                        selectedRoute,
                        selectedOrigin,
                        selectedDestination
                      )}
                    >
                      {selectedOrigin ? (
                        <NaverMapMarkerOverlay
                          latitude={selectedOrigin.coordinate.latitude}
                          longitude={selectedOrigin.coordinate.longitude}
                          caption={{ text: "출발" }}
                        />
                      ) : null}
                      {selectedDestination ? (
                        <NaverMapMarkerOverlay
                          latitude={selectedDestination.coordinate.latitude}
                          longitude={selectedDestination.coordinate.longitude}
                          caption={{ text: "도착" }}
                        />
                      ) : null}
                      {selectedRoute?.path?.length ? (
                        <NaverMapPolylineOverlay
                          coords={selectedRoute.path}
                          width={6}
                          color="#007d76"
                        />
                      ) : null}
                    </NaverMapView>
                  </View>
                </SectionCard>

                <SectionCard
                  eyebrow="Routes"
                  title="추천 출발 시간과 실제 경로 옵션"
                  action={
                    <Pressable onPress={handleSaveSchedule} style={styles.ghostButton}>
                      <Text style={styles.ghostButtonText}>일정 저장</Text>
                    </Pressable>
                  }
                >
                  {!plan ? (
                    <EmptyState text="먼저 계획 탭에서 출발지와 목적지를 선택해 주세요." />
                  ) : (
                    <>
                      <SummaryStrip
                        items={[
                          {
                            label: "권장 출발",
                            value: selectedRoute
                              ? relativeDepartureLabel(selectedRoute.departureAt)
                              : "--",
                          },
                          {
                            label: "도착 목표",
                            value: formatTime(plan.requestedArrivalAt),
                          },
                          {
                            label: "정시 확률",
                            value: selectedRoute
                              ? `${selectedRoute.onTimeProbability}%`
                              : "--",
                          },
                        ]}
                      />

                      {plan.routes.map((route) => (
                        <Pressable
                          key={route.id}
                          onPress={() => setSelectedRouteId(route.id)}
                          style={[
                            styles.routeCard,
                            selectedRouteId === route.id && styles.routeCardActive,
                          ]}
                        >
                          <View style={styles.routeHeader}>
                            <View style={styles.routeTextBlock}>
                              <Text style={styles.routeTitle}>{route.title}</Text>
                              <Text style={styles.routeSubtitle}>{route.subtitle}</Text>
                            </View>
                            <Text style={styles.routeProbability}>
                              {route.onTimeProbability}%
                            </Text>
                          </View>

                          <View style={styles.routeMetaGrid}>
                            <MetaItem label="출발" value={formatTime(route.departureAt)} />
                            <MetaItem label="소요" value={formatDuration(route.durationMs)} />
                            <MetaItem label="거리" value={formatDistance(route.distanceM)} />
                            <MetaItem
                              label="통행료"
                              value={`${route.tollFare.toLocaleString("ko-KR")}원`}
                            />
                          </View>

                          <View style={styles.optionRow}>
                            {route.tags.map((tag) => (
                              <Pill key={`${route.id}-${tag}`} text={tag} subtle />
                            ))}
                          </View>
                        </Pressable>
                      ))}
                    </>
                  )}
                </SectionCard>
              </>
            )}

            {activeTab === "live" && (
              <SectionCard
                eyebrow="Live"
                title="이동 중 재탐색 가이드"
                action={
                  <Pressable onPress={handleRefreshPlan} style={styles.ghostButton}>
                    <Text style={styles.ghostButtonText}>ETA 새로고침</Text>
                  </Pressable>
                }
              >
                {!selectedRoute ? (
                  <EmptyState text="경로가 아직 없습니다. 계획 탭에서 길찾기를 실행해 주세요." />
                ) : (
                  <>
                    <SummaryStrip
                      items={[
                        {
                          label: "현재 ETA",
                          value: formatDateTime(selectedRoute.arrivalAt),
                        },
                        {
                          label: "혼잡도",
                          value: `${selectedRoute.congestionScore.toFixed(1)} / 3.0`,
                        },
                        {
                          label: "안내 수",
                          value: `${selectedRoute.guide.length}개`,
                        },
                      ]}
                    />

                    {selectedRoute.guide.slice(0, 6).map((guide, index) => (
                      <View key={`${guide.instructions}-${index}`} style={styles.guideRow}>
                        <View style={styles.guideIndex}>
                          <Text style={styles.guideIndexText}>{index + 1}</Text>
                        </View>
                        <View style={styles.guideTextWrap}>
                          <Text style={styles.guideInstruction}>
                            {guide.instructions}
                          </Text>
                          <Text style={styles.guideMeta}>
                            {formatDistance(guide.distance)} ·{" "}
                            {formatDuration(guide.duration)}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </>
                )}
              </SectionCard>
            )}

            {activeTab === "settings" && (
              <>
                <SectionCard eyebrow="Integration" title="네이버 연동 상태">
                  <View style={styles.integrationRow}>
                    <Text style={styles.integrationLabel}>REST API 프록시</Text>
                    {healthLoading ? (
                      <ActivityIndicator color="#007d76" />
                    ) : (
                      <Text
                        style={[
                          styles.integrationValue,
                          apiConfigured ? styles.integrationSuccess : styles.integrationError,
                        ]}
                      >
                        {apiConfigured ? "설정 완료" : "API 키 확인 필요"}
                      </Text>
                    )}
                  </View>
                  <View style={styles.integrationRow}>
                    <Text style={styles.integrationLabel}>현재 위치</Text>
                    <Text style={styles.integrationValue}>
                      {currentLocation ? "사용 가능" : "권한 대기"}
                    </Text>
                  </View>
                  <Text style={styles.integrationHelp}>
                    Android 에뮬레이터는 기본값 `10.0.2.2`, iOS 시뮬레이터는
                    `127.0.0.1` 를 사용합니다. 실제 기기에서는
                    `EXPO_PUBLIC_API_BASE_URL` 을 PC의 LAN 주소로 바꿔 주세요.
                  </Text>
                </SectionCard>

                <SectionCard eyebrow="Defaults" title="기본 개인화">
                  <Text style={styles.fieldLabel}>여유 시간</Text>
                  <View style={styles.optionRow}>
                    {bufferOptions.map((value) => (
                      <ChipButton
                        key={`settings-${value}`}
                        label={`${value}분`}
                        active={bufferMinutes === value}
                        onPress={() => setBufferMinutes(value)}
                      />
                    ))}
                  </View>

                  <Text style={styles.fieldLabel}>추천 우선순위</Text>
                  <View style={styles.optionRow}>
                    {priorityOptions.map((option) => (
                      <ChipButton
                        key={`settings-${option.value}`}
                        label={option.label}
                        active={priority === option.value}
                        onPress={() => setPriority(option.value)}
                      />
                    ))}
                  </View>
                </SectionCard>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function AddressSearchField(props: {
  label: string;
  query: string;
  onChangeText: (value: string) => void;
  onSearch: () => void;
  loading: boolean;
  results: AddressCandidate[];
  selected: AddressCandidate | null;
  onSelect: (candidate: AddressCandidate) => void;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <View style={styles.searchRow}>
        <TextInput
          value={props.query}
          onChangeText={props.onChangeText}
          placeholder={`${props.label} 주소를 입력하세요`}
          placeholderTextColor="#708089"
          style={styles.textInput}
        />
        <Pressable onPress={props.onSearch} style={styles.searchButton}>
          {props.loading ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <Text style={styles.searchButtonText}>검색</Text>
          )}
        </Pressable>
      </View>

      {props.selected ? (
        <View style={styles.selectionCard}>
          <Text style={styles.selectionTitle}>{props.selected.title}</Text>
          <Text style={styles.selectionSubtitle}>{props.selected.subtitle}</Text>
        </View>
      ) : null}

      {props.results.length ? (
        <View style={styles.resultsList}>
          {props.results.map((candidate) => (
            <Pressable
              key={candidate.id}
              onPress={() => props.onSelect(candidate)}
              style={styles.resultItem}
            >
              <Text style={styles.resultTitle}>{candidate.title}</Text>
              <Text style={styles.resultSubtitle}>{candidate.subtitle}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function SectionCard(props: {
  eyebrow: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionEyebrow}>{props.eyebrow}</Text>
          <Text style={styles.sectionTitle}>{props.title}</Text>
        </View>
        {props.action}
      </View>
      {props.children}
    </View>
  );
}

function ChipButton(props: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      style={[styles.chipButton, props.active && styles.chipButtonActive]}
    >
      <Text
        style={[styles.chipButtonText, props.active && styles.chipButtonTextActive]}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

function SummaryStrip(props: {
  items: Array<{ label: string; value: string }>;
}) {
  return (
    <View style={styles.summaryStrip}>
      {props.items.map((item) => (
        <View key={item.label} style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>{item.label}</Text>
          <Text style={styles.summaryValue}>{item.value}</Text>
        </View>
      ))}
    </View>
  );
}

function MetaItem(props: { label: string; value: string }) {
  return (
    <View style={styles.metaItem}>
      <Text style={styles.metaLabel}>{props.label}</Text>
      <Text style={styles.metaValue}>{props.value}</Text>
    </View>
  );
}

function EmptyState(props: { text: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyStateText}>{props.text}</Text>
    </View>
  );
}

function Pill(props: { text: string; subtle?: boolean }) {
  return (
    <View style={[styles.pill, props.subtle && styles.pillSubtle]}>
      <Text style={[styles.pillText, props.subtle && styles.pillTextSubtle]}>
        {props.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f1e8",
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 18,
    gap: 16,
  },
  heroCard: {
    backgroundColor: "#123746",
    borderRadius: 28,
    padding: 22,
    gap: 18,
  },
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  heroEyebrow: {
    color: "#c3dbe1",
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff7ef",
    fontSize: 34,
    fontWeight: "800",
    marginBottom: 8,
  },
  heroCopy: {
    color: "#dce9eb",
    fontSize: 15,
    lineHeight: 22,
    maxWidth: 240,
  },
  metricCard: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 22,
    padding: 16,
    minWidth: 110,
    alignSelf: "flex-start",
  },
  metricLabel: {
    color: "#c9d9de",
    fontSize: 12,
    marginBottom: 8,
  },
  metricValue: {
    color: "#fff8ef",
    fontSize: 26,
    fontWeight: "800",
  },
  heroPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tabRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tabButton: {
    backgroundColor: "#efe7db",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 999,
  },
  tabButtonActive: {
    backgroundColor: "#007d76",
  },
  tabButtonText: {
    color: "#48616c",
    fontWeight: "700",
  },
  tabButtonTextActive: {
    color: "#ffffff",
  },
  sectionCard: {
    backgroundColor: "rgba(255, 252, 246, 0.9)",
    borderRadius: 28,
    padding: 20,
    gap: 16,
    borderWidth: 1,
    borderColor: "rgba(18, 55, 70, 0.08)",
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  sectionEyebrow: {
    color: "#6f7f87",
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  sectionTitle: {
    color: "#112d38",
    fontSize: 24,
    fontWeight: "800",
  },
  ghostButton: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "rgba(17, 45, 56, 0.12)",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ghostButtonText: {
    color: "#56707a",
    fontWeight: "700",
  },
  fieldGroup: {
    gap: 10,
  },
  fieldLabel: {
    color: "#28434d",
    fontWeight: "700",
    fontSize: 14,
  },
  searchRow: {
    flexDirection: "row",
    gap: 10,
  },
  textInput: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: "#102733",
    borderWidth: 1,
    borderColor: "rgba(17,45,56,0.09)",
  },
  searchButton: {
    backgroundColor: "#007d76",
    borderRadius: 18,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  searchButtonText: {
    color: "#ffffff",
    fontWeight: "700",
  },
  selectionCard: {
    backgroundColor: "#f5faf9",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "rgba(0,125,118,0.12)",
  },
  selectionTitle: {
    color: "#123746",
    fontWeight: "800",
    marginBottom: 4,
  },
  selectionSubtitle: {
    color: "#698089",
    lineHeight: 20,
  },
  resultsList: {
    gap: 8,
  },
  resultItem: {
    backgroundColor: "#fffdf9",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "rgba(17,45,56,0.08)",
  },
  resultTitle: {
    color: "#0f2c37",
    fontWeight: "700",
    marginBottom: 4,
  },
  resultSubtitle: {
    color: "#6c7b82",
    lineHeight: 19,
  },
  dateButton: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: "rgba(17,45,56,0.09)",
  },
  dateButtonText: {
    color: "#102733",
    fontWeight: "700",
  },
  optionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chipButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#efe6d8",
  },
  chipButtonActive: {
    backgroundColor: "#007d76",
  },
  chipButtonText: {
    color: "#4e636b",
    fontWeight: "700",
  },
  chipButtonTextActive: {
    color: "#ffffff",
  },
  primaryActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  primaryButton: {
    backgroundColor: "#007d76",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 18,
    minWidth: 150,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#ffffff",
    fontWeight: "800",
  },
  secondaryButton: {
    backgroundColor: "#dcedeb",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: "#006a64",
    fontWeight: "800",
  },
  scheduleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    padding: 16,
    backgroundColor: "#fffdf9",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(17,45,56,0.08)",
  },
  scheduleTextWrap: {
    flex: 1,
    gap: 4,
  },
  scheduleTitle: {
    color: "#133241",
    fontWeight: "800",
    fontSize: 16,
  },
  scheduleSubtitle: {
    color: "#6d7f88",
  },
  scheduleTime: {
    color: "#163a46",
    fontWeight: "700",
    maxWidth: 120,
    textAlign: "right",
  },
  mapShell: {
    height: 280,
    overflow: "hidden",
    borderRadius: 24,
  },
  map: {
    flex: 1,
  },
  routeCard: {
    backgroundColor: "#fffefb",
    borderRadius: 22,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(17,45,56,0.08)",
  },
  routeCardActive: {
    borderColor: "#007d76",
    backgroundColor: "#f3fbfa",
  },
  routeHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  routeTextBlock: {
    flex: 1,
    gap: 4,
  },
  routeTitle: {
    color: "#102b37",
    fontSize: 18,
    fontWeight: "800",
  },
  routeSubtitle: {
    color: "#6f7f87",
    lineHeight: 20,
  },
  routeProbability: {
    color: "#007d76",
    fontSize: 22,
    fontWeight: "900",
  },
  routeMetaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  metaItem: {
    minWidth: "46%",
    backgroundColor: "#f7f2ea",
    borderRadius: 18,
    padding: 12,
    gap: 4,
  },
  metaLabel: {
    color: "#6a7c84",
    fontSize: 12,
  },
  metaValue: {
    color: "#123746",
    fontWeight: "800",
  },
  summaryStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  summaryItem: {
    flex: 1,
    minWidth: 95,
    backgroundColor: "#f7f2ea",
    borderRadius: 18,
    padding: 14,
    gap: 4,
  },
  summaryLabel: {
    color: "#708088",
    fontSize: 12,
  },
  summaryValue: {
    color: "#133746",
    fontWeight: "800",
  },
  guideRow: {
    flexDirection: "row",
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "rgba(17,45,56,0.08)",
  },
  guideIndex: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#007d76",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  guideIndexText: {
    color: "#ffffff",
    fontWeight: "800",
  },
  guideTextWrap: {
    flex: 1,
    gap: 4,
  },
  guideInstruction: {
    color: "#10313d",
    fontWeight: "700",
    lineHeight: 21,
  },
  guideMeta: {
    color: "#6c7c83",
  },
  integrationRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
    gap: 12,
  },
  integrationLabel: {
    color: "#21404a",
    fontWeight: "700",
  },
  integrationValue: {
    color: "#38545f",
    fontWeight: "800",
  },
  integrationSuccess: {
    color: "#007d76",
  },
  integrationError: {
    color: "#ce553a",
  },
  integrationHelp: {
    color: "#6b7f86",
    lineHeight: 21,
    marginTop: 8,
  },
  emptyState: {
    padding: 18,
    borderRadius: 20,
    backgroundColor: "#f9f5ee",
    borderWidth: 1,
    borderColor: "rgba(17,45,56,0.08)",
  },
  emptyStateText: {
    color: "#6c7c83",
    lineHeight: 20,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 999,
  },
  pillSubtle: {
    backgroundColor: "#e4f3f1",
  },
  pillText: {
    color: "#eff8f7",
    fontWeight: "700",
    fontSize: 12,
  },
  pillTextSubtle: {
    color: "#006862",
  },
});
