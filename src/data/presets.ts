import type { AddressCandidate, SavedSchedule } from "../types/naver";

export const presetPlaces: AddressCandidate[] = [
  {
    id: "gangnam-station",
    title: "강남역",
    subtitle: "서울 강남구 강남대로 396",
    roadAddress: "서울 강남구 강남대로 396",
    coordinate: { latitude: 37.4979517, longitude: 127.0276188 },
  },
  {
    id: "seongsu-station",
    title: "성수역",
    subtitle: "서울 성동구 아차산로 100",
    roadAddress: "서울 성동구 아차산로 100",
    coordinate: { latitude: 37.544581, longitude: 127.055961 },
  },
  {
    id: "pangyo-techno-valley",
    title: "판교테크노밸리",
    subtitle: "경기 성남시 분당구 판교로 242",
    roadAddress: "경기 성남시 분당구 판교로 242",
    coordinate: { latitude: 37.402001, longitude: 127.106957 },
  },
  {
    id: "incheon-airport",
    title: "인천국제공항 제1터미널",
    subtitle: "인천 중구 공항로 272",
    roadAddress: "인천 중구 공항로 272",
    coordinate: { latitude: 37.4601908, longitude: 126.4406957 },
  },
  {
    id: "coex",
    title: "코엑스",
    subtitle: "서울 강남구 영동대로 513",
    roadAddress: "서울 강남구 영동대로 513",
    coordinate: { latitude: 37.511685, longitude: 127.059151 },
  },
];

export const presetSchedules: SavedSchedule[] = [
  {
    id: "schedule-office",
    title: "오전 회의",
    origin: presetPlaces[1],
    destination: presetPlaces[2],
    arrivalAt: new Date(Date.now() + 1000 * 60 * 60 * 3).toISOString(),
    bufferMinutes: 15,
  },
  {
    id: "schedule-airport",
    title: "공항 체크인",
    origin: presetPlaces[0],
    destination: presetPlaces[3],
    arrivalAt: new Date(Date.now() + 1000 * 60 * 60 * 8).toISOString(),
    bufferMinutes: 20,
  },
];
