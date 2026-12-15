import { StyleSheet } from "react-native";
import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLedgerContext } from "../../src/hooks/LedgerProvider";
import { TABS } from "../../src/navigation";
import { useTheme } from "../../src/theme";

export default function TabsLayout() {
  const theme = useTheme();
  const { triggerRootReset } = useLedgerContext();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.tabBarInactive,
        tabBarStyle: {
          backgroundColor: theme.tabBarBg,
          borderTopColor: theme.border,
          borderTopWidth: StyleSheet.hairlineWidth,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "500",
        },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          listeners={{
            tabPress: () => {
              triggerRootReset();
            },
          }}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, focused, size }) => (
              <Ionicons
                name={focused ? tab.activeIcon : tab.icon}
                size={size}
                color={
                  typeof color === "string"
                    ? color
                    : focused
                      ? theme.accent
                      : theme.tabBarInactive
                }
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
