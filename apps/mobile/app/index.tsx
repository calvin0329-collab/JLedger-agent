import { Redirect } from "expo-router";
import { ROOT_REDIRECT } from "../src/navigation";

export default function RootIndex() {
  return <Redirect href={ROOT_REDIRECT} />;
}
