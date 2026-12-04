import type { Metadata } from "next";
import WeatherClient from "@/components/WeatherClient";
import { getSpots } from "@/lib/data";

export const metadata: Metadata = { title: "날씨" };

/** 날씨 메뉴: 내 농장(또는 고른 지역)에서 가장 가까운 관측지점의 예보·최근 관측. 화면은 WeatherClient */
export default async function WeatherPage() {
  const spots = await getSpots();
  return <WeatherClient spots={spots.map(({ spot_code, name, lat, lon, sigungu }) => ({ spot_code, name, lat, lon, sigungu }))} />;
}
