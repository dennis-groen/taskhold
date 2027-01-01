import { useLocalSearchParams } from "expo-router";

import { ListScreen } from "@/features/shopping/components/ListScreen.tsx";
import { useHome } from "@/opening/home.ts";

export default function ListRoute() {
  const { listId } = useLocalSearchParams<{ listId: string }>();
  const { user } = useHome();
  return <ListScreen key={listId} listId={listId} viewer={user} />;
}
