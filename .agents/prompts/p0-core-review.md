You are gemini:neon (gemini-4-neon-high/high), the independent cross-family reviewer for task p0-core, review 1. You are READ-ONLY: do not modify files or run shell commands, Git or tests.

Spec: P0 inline below. Changed files: client/src/lib.ts, packages/core/{src/*.ts,tests/core.test.ts,package.json,tsconfig.json,bun.lock}, scripts/sync-core.ts.

Scope: P0 pure TypeScript core extraction only. No feature fixes. Keep public exports and behavior. User approved guarded identical refund copy without editing server actions. Canonical core constants must equal unchanged server mirror because direct server import fails TS6059. Manual sync script with --check. CI separately coordinated. Ignore generated lockfile and external Muse/Simulator gates. Use only this prompt. No tools.
- Review 1: the full change for this task.
- Review 2+: ONLY the FAIL items from the previous review and the lines changed to fix them. Do not raise new minor issues outside that scope.

## Coordinator already verified (do not redo)
Original module suite and snapshots pass before and after, 120 core, 10 mobile, 3 seed tests green, both strict typechecks and iOS Expo JS export passed. Exact SHA equality constants and unchanged server, normalized ledger suffix identical after ACCOUNT_KIND_LABELS. Pinned 24 server and 42 client runtime exports, all 23 constants. Protected files zero diff. Root TS2688 before any edits, no local Muse SDK.

## Diff
diff --git a/client/src/lib.ts b/client/src/lib.ts
index b3ab359..635950e 100644
--- a/client/src/lib.ts
+++ b/client/src/lib.ts
@@ -1,943 +1,56 @@
-// Client-side mirror of the base taxonomy (server enforces the same list).
-// Neon scheme: Kids & Education is its own category; 酒水 stays top-level
-// and school lunch provider stays Dining · 孩子午餐.
-
-export const EXPENSE_CATEGORIES = [
-  "Housing",
-  "Groceries",
-  "Dining",
-  "酒水",
-  "Transport",
-  "Utilities & Subs",
-  "Shopping",
-  "Health",
-  "Travel",
-  "Entertainment",
-  "Kids & Education",
-  "Uncategorized",
-] as const;
-
-export const INCOME_CATEGORIES = ["Salary", "Other Income"] as const;
-export const TRANSFER_CATEGORY = "Internal Transfer";
-
-export type TxType = "expense" | "income" | "transfer";
-export type AccountKind = "cash" | "investment" | "credit_card" | "liability";
-
-export function categoriesForType(type: TxType): readonly string[] {
-  if (type === "expense") return EXPENSE_CATEGORIES;
-  if (type === "income") return INCOME_CATEGORIES;
-  return [TRANSFER_CATEGORY];
-}
-
-export const SUBCATEGORIES: Record<string, readonly string[]> = {
-  Housing: ["房租/房贷", "物业/地税", "维修", "家具家电"],
-  Groceries: [
-    "肉类",
-    "蔬菜水果",
-    "主食粮油",
-    "调料干货",
-    "零食饮料",
-    "熟食",
-    "乳制品",
-    "冷冻食品",
-    "其他食材",
-  ],
-  Dining: ["正餐", "快餐", "咖啡奶茶", "外卖", "小吃甜点", "孩子午餐"],
-  "酒水": ["啤酒", "葡萄酒", "烈酒", "其他酒水"],
-  Transport: ["油费/充电", "停车", "公共交通", "维修保养", "罚单", "保险/牌照"],
-  "Utilities & Subs": ["水电燃气", "网络/手机", "订阅服务", "其他账单", "银行手续费与罚金"],
-  Shopping: ["衣物", "家居日用", "电子产品", "孩子用品", "运动户外", "个护美容", "其他购物", "儿童服饰"],
-  Health: ["药品", "门诊/牙科", "保险", "健身"],
-  Travel: ["机票", "住宿", "交通", "餐饮", "门票活动"],
-  Entertainment: ["电影/演出", "游戏", "书影音", "其他娱乐", "俱乐部会费", "活动与社交"],
-  "Kids & Education": ["学费与托育", "课外班与私教", "营地项目", "校园餐饮与杂费"],
-  Uncategorized: [],
-  Salary: ["工资", "奖金"],
-  "Other Income": ["退款", "利息", "其他"],
-  "Internal Transfer": [],
-};
-
-export const TAX_SUBCATEGORY = "税费";
-
-export function subcategoriesForCategory(category: string): readonly string[] {
-  return SUBCATEGORIES[category] ?? [];
-}
-
-export type LineItem = {
-  name: string;
-  subcategory: string;
-  quantity?: number;
-  unitPriceCents?: number;
-  amountCents: number;
-};
-
-const GROCERY_ITEM_RULES: [readonly string[], string][] = [
-  [["凉皮", "熟食", "烤鸭", "烧腊", "卤味", "sesame paste noodle", "noodle special"], "熟食"],
-  [["大米", "面包", "面条", "面粉", "馒头", "rice", "bread", "brioche", "flour", "pasta", "面包酱", "toast spread"], "主食粮油"],
-  [["排骨", "猪筒骨", "猪肉", "牛肉", "鸡肉", "羊肉", "鱼", "虾", "海鲜", "肉", "pork", "beef", "chicken", "lamb", "salmon", "spare rib", "leg bone"], "肉类"],
-  [["豆芽", "秋葵", "西葫芦", "莲藕", "蔬菜", "水果", "苹果", "香蕉", "橙", "瓜", "菜", "葱", "姜", "蒜", "beansprout", "bean sprout", "okra", "zucchini", "lotus root", "vegetable", "fruit"], "蔬菜水果"],
-  [["八角", "调料", "酱油", "醋", "盐", "糖", "香料", "star anise", "spice", "soy sauce"], "调料干货"],
-  [["牛奶", "酸奶", "奶酪", "芝士", "黄油", "鸡蛋", "milk", "yogurt", "cheese", "butter", "egg"], "乳制品"],
-  [["冷冻", "速冻", "frozen", "冰淇淋", "ice cream"], "冷冻食品"],
-  [["零食", "薯片", "饼干", "糖果", "巧克力", "饮料", "可乐", "果汁", "snack", "chips", "cookie", "candy", "chocolate", "juice", "soda"], "零食饮料"],
-];
-
-const DINING_ITEM_RULES: [readonly string[], string][] = [
-  [["kidssential", "lunch program", "学校午餐", "孩子午餐"], "孩子午餐"],
-  [["sweet fries", "cheese crackers", "yogurt parfait", "蛋糕", "甜点", "马卡龙", "macaron", " pastry", "pastry", "croissant", "可颂", "饼干", "cookie", "cracker", "parfait"], "小吃甜点"],
-  [["咖啡", "奶茶", "coffee", "latte", "cappuccino", "espresso", "bubble tea", "果汁", "juice"], "咖啡奶茶"],
-  [["chicken fingers", "butter pasta", "正餐", "午餐", "晚餐", "lunch", "dinner"], "正餐"],
-  [["汉堡", "burger", "wrap", "卷饼", "炸鸡", "fried chicken", "hot dog", "热狗", "薯条", "fries", "披萨", "pizza"], "快餐"],
-];
-
-const SHOPPING_ITEM_RULES: [readonly string[], string][] = [
-  [["儿童服饰", "儿童服装", "孩子衣服", "孩子鞋", "儿童鞋", "kids sweatpant", "kids sweater", "kids clothing", "children's clothing", "childrens clothing", "kids shoes", "children shoes"], "儿童服饰"],
-  [["滑雪", "ski", "snowboard", "雪板", "雪镜", "头盔"], "运动户外"],
-  [["耳机", "手机", "电脑", "平板", "充电器", "headphone", "phone", "laptop", "tablet", "charger"], "电子产品"],
-  [["宝宝", "儿童", "婴儿", "kids", "baby", "尿布", "奶粉"], "孩子用品"],
-];
-
-const KIDS_EDUCATION_ITEM_RULES: [readonly string[], string][] = [
-  [["营地", "夏令营", "冬令营", "春令营", "day camp", "summer camp", "march break camp", "camp program"], "营地项目"],
-  [["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "preschool", "nursery school"], "学费与托育"],
-  [["校园餐饮", "校内餐饮", "学校餐费", "meal plan", "campus dining", "school fees", "校园杂费"], "校园餐饮与杂费"],
-  [["课外班", "兴趣班", "私教", "半私教", "补习", "aquakids", "滑冰", "合唱", "游泳", "钢琴", "舞蹈", "足球课", "篮球课", "网球课", "skating", "learn to skate", "little blades", "choir", "swim", "lesson", "tutoring", "private lesson", "semi-private"], "课外班与私教"],
-];
-
-const ENTERTAINMENT_ITEM_RULES: [readonly string[], string][] = [
-  [["俱乐部会费", "会费", "dues", "membership dues", "club dues"], "俱乐部会费"],
-  [["活动与社交", "elsa", "outdoor skate", "social event", "club event", "俱乐部活动", "社交活动"], "活动与社交"],
-  [["电影", "演出", "movie", "cinema", "concert"], "电影/演出"],
-  [["彩票", "lotto", "olg", "游戏", "game"], "游戏"],
-  [["书", "音乐", "book", "music"], "书影音"],
-];
-
-const UTILITIES_ITEM_RULES: [readonly string[], string][] = [
-  [["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "dishonoured", "dishonored"], "银行手续费与罚金"],
-  [["订阅", "subscription", "月费", "会员"], "订阅服务"],
-  [["水电", "燃气", "hydro", "electric", "gas bill", "water bill"], "水电燃气"],
-  [["网络", "手机", "宽带", "internet", "mobile", "rogers", "bell", "telus"], "网络/手机"],
-];
-
-const ALCOHOL_ITEM_RULES: [readonly string[], string][] = [
-  [["啤酒", "beer", "lager", "ale"], "啤酒"],
-  [["葡萄酒", "红酒", "白葡萄酒", "wine", "rosé", "rose wine"], "葡萄酒"],
-  [["威士忌", "whisky", "whiskey", "白酒", "伏特加", "vodka", "金酒", "朗姆", "rum", "龙舌兰", "tequila"], "烈酒"],
-];
-
-const LINE_ITEM_RULES_BY_CATEGORY: Record<string, [readonly string[], string][]> = {
-  Groceries: GROCERY_ITEM_RULES,
-  Dining: DINING_ITEM_RULES,
-  Shopping: SHOPPING_ITEM_RULES,
-  "酒水": ALCOHOL_ITEM_RULES,
-  "Kids & Education": KIDS_EDUCATION_ITEM_RULES,
-  Entertainment: ENTERTAINMENT_ITEM_RULES,
-  "Utilities & Subs": UTILITIES_ITEM_RULES,
-};
-
-export function classifyLineItem(nameInput: string, category: string): string {
-  const name = nameInput.trim().toLowerCase();
-  if (!name) return "";
-  if (name === "hst" || name === "tax" || name === "税" || name.includes("税费")) {
-    return TAX_SUBCATEGORY;
-  }
-  const rules = LINE_ITEM_RULES_BY_CATEGORY[category];
-  if (!rules) return "";
-  for (const [words, sub] of rules) {
-    if (words.some((w) => name.includes(w))) return sub;
-  }
-  return "";
-}
-
-const SUBCATEGORY_KEYWORD_RULES: Record<string, [readonly string[], string][]> = {
-  Dining: [
-    // school lunch provider stays Dining · 孩子午餐 under the Neon scheme.
-    [["kidssential", "lunch program", "学校午餐", "孩子午餐"], "孩子午餐"],
-    [["sweet fries", "cheese crackers", "yogurt parfait", "甜点", "蛋糕", "小吃", "bakery", "面包房", "ladurée", "laduree", "patisserie", "马卡龙", "macaron", "cracker", "parfait"], "小吃甜点"],
-    [["咖啡", "奶茶", "coffee", "cafe", "café", "tim hortons", "starbucks", "茶饮", "果汁", "juice"], "咖啡奶茶"],
-    [["外卖", "delivery", "uber eats", "doordash", "饭团"], "外卖"],
-    [["快餐", "汉堡", "炸鸡", "burger", "mcdonald", "kfc", "hot dog", "热狗", "food court"], "快餐"],
-    [["chicken fingers", "butter pasta", "午饭", "晚饭", "午餐", "晚餐", "早餐", "正餐", "lunch", "dinner", "breakfast", "餐厅", "餐馆", "restaurant", "intersections"], "正餐"],
-  ],
-  "Kids & Education": [
-    [["营地", "夏令营", "冬令营", "春令营", "day camp", "summer camp", "march break camp", "camp program"], "营地项目"],
-    [["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "preschool", "nursery school"], "学费与托育"],
-    [["校园餐饮", "校内餐饮", "学校餐费", "meal plan", "campus dining", "school fees", "校园杂费"], "校园餐饮与杂费"],
-    [["课外班", "兴趣班", "私教", "半私教", "补习", "aquakids", "滑冰", "合唱", "游泳", "钢琴", "舞蹈", "足球课", "篮球课", "网球课", "skating", "learn to skate", "little blades", "choir", "swim", "lesson", "tutoring", "private lesson", "semi-private", "课程"], "课外班与私教"],
-  ],
-  "酒水": [
-    [["啤酒", "beer"], "啤酒"],
-    [["葡萄酒", "红酒", "白葡萄酒", "wine"], "葡萄酒"],
-    [["白酒", "威士忌", "伏特加", "烈酒", "whisky", "vodka", "liquor"], "烈酒"],
-    [["lcbo", "beer store", "酒水", "酒类"], "其他酒水"],
-  ],
-  "Utilities & Subs": [
-    [["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "dishonoured", "dishonored", "罚金"], "银行手续费与罚金"],
-    [["订阅", "subscription", "月费", "会员"], "订阅服务"],
-    [["水电", "燃气", "hydro", "electric", "gas bill", "water bill"], "水电燃气"],
-    [["网络", "手机", "宽带", "internet", "mobile", "rogers", "bell", "telus"], "网络/手机"],
-  ],
-  Entertainment: [
-    [["俱乐部会费", "会费", "dues", "membership dues", "club dues"], "俱乐部会费"],
-    [["活动与社交", "elsa", "outdoor skate", "social event", "club event", "俱乐部活动", "社交活动"], "活动与社交"],
-    [["电影", "演出", "movie", "cinema", "concert"], "电影/演出"],
-    [["彩票", "lotto", "olg", "游戏", "game"], "游戏"],
-    [["书", "音乐", "book", "music"], "书影音"],
-  ],
-  Health: [
-    [["药", "pharmacy", "shoppers drug"], "药品"],
-    [["牙科", "门诊", "诊所", "dental", "clinic", "doctor"], "门诊/牙科"],
-    [["健身", "gym", "fitness"], "健身"],
-    [["保险", "insurance"], "保险"],
-  ],
-  Travel: [
-    [["机票", "flight", "airline", "air canada"], "机票"],
-    [["酒店", "住宿", "hotel", "airbnb"], "住宿"],
-    [["门票", "ticket", "pass"], "门票活动"],
-  ],
-  Transport: [
-    [["停车", "parking"], "停车"],
-    [["罚单", "ticket", "fine"], "罚单"],
-    [["维修", "保养", "repair", "maintenance"], "维修保养"],
-    [["油费", "加油", "充电", "gas", "fuel", "charging", "chargepoint"], "油费/充电"],
-    [["公交", "地铁", "ttc", "presto", "transit"], "公共交通"],
-    [["保险", "牌照", "insurance", "licence", "license"], "保险/牌照"],
-  ],
-  Shopping: [
-    [["儿童服饰", "儿童服装", "孩子衣服", "孩子鞋", "儿童鞋", "club gear", "kids sweatpant", "kids sweater", "kids clothing", "children's clothing", "childrens clothing", "kids shoes", "children shoes"], "儿童服饰"],
-    [["孩子", "儿童", "宝宝", "kids", "baby"], "孩子用品"],
-    [["运动", "滑雪", "户外", "decathlon", "迪卡侬", "sports"], "运动户外"],
-    [["电子", "手机", "电脑", "耳机", "electronics"], "电子产品"],
-    [["衣物", "衣服", "鞋", "clothing", "shoes"], "衣物"],
-    [["家居", "家具", "日用", "home"], "家居日用"],
-  ],
-  Housing: [
-    [["房租", "房贷", "rent", "mortgage"], "房租/房贷"],
-    [["物业", "地税", "property tax", "condo fee"], "物业/地税"],
-    [["维修", "repair"], "维修"],
-    [["家具", "家电", "furniture", "appliance"], "家具家电"],
-  ],
-};
-
-export function suggestSubcategory(
-  category: string,
-  merchantInput: string,
-  noteInput: string,
-): string {
-  const rules = SUBCATEGORY_KEYWORD_RULES[category];
-  if (!rules) return "";
-  const combined = `${merchantInput} ${noteInput}`.trim().toLowerCase();
-  for (const [words, sub] of rules) {
-    if (words.some((w) => combined.includes(w))) return sub;
-  }
-  return "";
-}
-
-export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
-
-// Mirror of the server smart-suggestion rules (server/src/constants.ts):
-// keyword defaults applied only when the user has not picked a category
-// themselves; null means "no confident suggestion, leave Uncategorized".
-const ALCOHOL_KEYWORDS = [
-  "lcbo",
-  "beer store",
-  "liquor",
-  "winery",
-  "brewery",
-  "wine",
-  "beer",
-  "酒庄",
-  "酒水",
-  "酒类",
-  "啤酒",
-  "葡萄酒",
-  "红酒",
-  "白酒",
-  "洋酒",
-] as const;
-
-const DINING_MERCHANT_KEYWORDS = [
-  "tim hortons",
-  "ladurée",
-  "laduree",
-  "kidssential",
-  "restaurant",
-  "cafe",
-  "café",
-  "coffee",
-  "bakery",
-  "餐厅",
-  "餐馆",
-  "咖啡",
-] as const;
-
-const GROCERY_MERCHANT_KEYWORDS = [
-  "freshway",
-  "foodmart",
-  "grocery",
-  "groceries",
-  "supermarket",
-  "超市",
-  "菜市场",
-] as const;
-
-/** Note phrases for the kids' school lunch program (school lunch provider):
- * a strong, high-confidence Dining · 孩子午餐 signal on their own. */
-const KIDS_LUNCH_NOTE_KEYWORDS = ["lunch program", "学校午餐", "孩子午餐"] as const;
-const DINING_NOTE_STRONG = ["food court", "热狗", "hot dog", "外卖", "餐饮"] as const;
-const GROCERY_NOTE_KEYWORDS = ["买菜", "食材", "超市", "菜市场"] as const;
-const DINING_NOTE_GENERIC = [
-  "lunch",
-  "dinner",
-  "breakfast",
-  "午餐",
-  "晚餐",
-  "早餐",
-  "午饭",
-  "晚饭",
-] as const;
-
-function includesAny(text: string, words: readonly string[]): boolean {
-  return words.some((w) => text.includes(w));
-}
-
-export type SpecificContentSuggestion = {
-  category: ExpenseCategory;
-  subcategory: string;
-  basis: string;
-};
-
-const BANK_FEE_KEYWORDS = [
-  "银行手续费",
-  "退票费",
-  "return item charge",
-  "nsf",
-  "non-sufficient",
-  "overdraft fee",
-  "bank fee",
-  "dishonoured",
-  "dishonored",
-] as const;
-
-const KIDS_COURSE_KEYWORDS = [
-  "课外班",
-  "兴趣班",
-  "私教",
-  "半私教",
-  "补习",
-  "aquakids",
-  "tutoring",
-  "private lesson",
-  "semi-private",
-  "learn to skate",
-  "beginner skating",
-  "little blades",
-  "junior choir",
-] as const;
-
-const CHILD_CONTEXT_KEYWORDS = [
-  "child",
-  "child",
-  "孩子",
-  "儿童",
-  "kids",
-  "children",
-  "junior",
-  "little blades",
-  "aquakids",
-] as const;
-
-const COURSE_CONTEXT_KEYWORDS = [
-  ...KIDS_COURSE_KEYWORDS,
-  "课程",
-  "滑冰课",
-  "合唱课",
-  "游泳课",
-  "钢琴课",
-  "舞蹈课",
-  "足球课",
-  "篮球课",
-  "网球课",
-  "lesson",
-  "class",
-  "classes",
-  "choir",
-  "skating",
-  "swim",
-] as const;
-
-/** Mirror of the server Neon content-first rules. */
-export function specificContentSuggestion(
-  merchantInput: string,
-  noteInput: string,
-  amountCents?: number,
-): SpecificContentSuggestion | null {
-  const merchant = merchantInput.trim().toLowerCase();
-  const note = noteInput.trim().toLowerCase();
-  const combined = `${merchant} ${note}`;
-  const club =
-    merchant.includes("club") || combined.includes("membership club");
-
-  if (
-    merchant.includes("kidssential") ||
-    includesAny(note, KIDS_LUNCH_NOTE_KEYWORDS)
-  ) {
-    return {
-      category: "Dining",
-      subcategory: "孩子午餐",
-      basis: "school lunch provider 保持餐饮 · 孩子午餐",
-    };
-  }
-  if (combined.includes("club gear")) {
-    return {
-      category: "Shopping",
-      subcategory: "儿童服饰",
-      basis: "Club Gear 孩子衣服归购物 · 儿童服饰",
-    };
-  }
-  if (combined.includes("intersections")) {
-    return {
-      category: "Dining",
-      subcategory:
-        suggestSubcategory("Dining", merchantInput, noteInput) || "正餐",
-      basis: "club restaurant 餐饮归餐饮",
-    };
-  }
-
-  const bankFee = includesAny(combined, BANK_FEE_KEYWORDS);
-  const clubDues =
-    /\bdues\b/.test(combined) ||
-    combined.includes("俱乐部会费") ||
-    ((club || combined.includes("club") || combined.includes("俱乐部")) &&
-      (combined.includes("会费") || combined.includes("membership")));
-  if (bankFee && clubDues) {
-    const absAmount = Math.abs(amountCents ?? 0);
-    if (absAmount > 0 && absAmount <= 10000) {
-      return {
-        category: "Utilities & Subs",
-        subcategory: "银行手续费与罚金",
-        basis: "银行退票费单独归账单与订阅 · 银行手续费与罚金",
-      };
-    }
-    return {
-      category: "Entertainment",
-      subcategory: "俱乐部会费",
-      basis: "俱乐部会费归娱乐 · 俱乐部会费",
-    };
-  }
-  if (bankFee) {
-    return {
-      category: "Utilities & Subs",
-      subcategory: "银行手续费与罚金",
-      basis: "银行退票费归账单与订阅 · 银行手续费与罚金",
-    };
-  }
-  if (clubDues) {
-    return {
-      category: "Entertainment",
-      subcategory: "俱乐部会费",
-      basis: "俱乐部会费归娱乐 · 俱乐部会费",
-    };
-  }
-
-  const clubActivity =
-    combined.includes("elsa") ||
-    combined.includes("outdoor skate") ||
-    combined.includes("活动与社交") ||
-    combined.includes("俱乐部活动") ||
-    combined.includes("社交活动") ||
-    combined.includes("social event") ||
-    combined.includes("club event");
-  const lessonContext = includesAny(combined, [
-    "私教",
-    "半私教",
-    "lesson",
-    "class",
-    "课程",
-    "课外班",
-    "兴趣班",
-  ]);
-  if (clubActivity && !lessonContext) {
-    return {
-      category: "Entertainment",
-      subcategory: "活动与社交",
-      basis: "俱乐部活动归娱乐 · 活动与社交",
-    };
-  }
-
-  const kidsSubcategory = suggestSubcategory(
-    "Kids & Education",
-    merchantInput,
-    noteInput,
-  );
-  const explicitKidsDomain =
-    kidsSubcategory === "营地项目" ||
-    kidsSubcategory === "学费与托育" ||
-    kidsSubcategory === "校园餐饮与杂费";
-  const clubKidsCourse =
-    club &&
-    (includesAny(combined, KIDS_COURSE_KEYWORDS) ||
-      (includesAny(combined, ["skating", "choir", "swim", "滑冰", "合唱", "游泳"]) &&
-        includesAny(combined, CHILD_CONTEXT_KEYWORDS)));
-  const generalKidsCourse =
-    includesAny(combined, CHILD_CONTEXT_KEYWORDS) &&
-    includesAny(combined, COURSE_CONTEXT_KEYWORDS);
-  if (explicitKidsDomain || clubKidsCourse || generalKidsCourse) {
-    return {
-      category: "Kids & Education",
-      subcategory: kidsSubcategory || "课外班与私教",
-      basis: `孩子教育支出归育儿教育 · ${kidsSubcategory || "课外班与私教"}`,
-    };
-  }
-
-  if (
-    includesAny(combined, [
-      "儿童服饰",
-      "儿童服装",
-      "孩子衣服",
-      "孩子鞋",
-      "儿童鞋",
-      "kids sweatpant",
-      "kids sweater",
-      "kids clothing",
-      "children's clothing",
-      "childrens clothing",
-      "kids shoes",
-      "children shoes",
-    ])
-  ) {
-    return {
-      category: "Shopping",
-      subcategory: "儿童服饰",
-      basis: "孩子衣服鞋帽仍归购物 · 儿童服饰",
-    };
-  }
-
-  return null;
-}
-
-export function suggestExpenseCategory(
-  merchantInput: string,
-  noteInput: string,
-): ExpenseCategory | null {
-  const merchant = merchantInput.trim().toLowerCase();
-  const note = noteInput.trim().toLowerCase();
-  const combined = `${merchant} ${note}`;
-
-  const specific = specificContentSuggestion(merchantInput, noteInput);
-  if (specific) return specific.category;
-  if (includesAny(combined, ALCOHOL_KEYWORDS)) return "酒水";
-  if (combined.includes("costco")) {
-    return includesAny(note, DINING_NOTE_STRONG) ? "Dining" : "Groceries";
-  }
-  if (includesAny(merchant, DINING_MERCHANT_KEYWORDS)) return "Dining";
-  if (includesAny(merchant, GROCERY_MERCHANT_KEYWORDS)) return "Groceries";
-  if (includesAny(note, DINING_NOTE_STRONG)) return "Dining";
-  if (includesAny(note, GROCERY_NOTE_KEYWORDS)) return "Groceries";
-  if (includesAny(note, DINING_NOTE_GENERIC)) return "Dining";
-  return null;
-}
-
-export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
-  cash: "现金",
-  investment: "投资",
-  credit_card: "信用卡",
-  liability: "负债",
-};
-
-/** "$1,234.56" from integer cents; sign shown when negative. */
-export function fmtMoney(cents: number): string {
-  const sign = cents < 0 ? "−" : "";
-  const abs = Math.abs(cents);
-  const dollars = Math.floor(abs / 100);
-  const rest = abs % 100;
-  return `${sign}$${dollars.toLocaleString("en-CA")}.${String(rest).padStart(2, "0")}`;
-}
-
-/** Parse a user-typed dollar string ("133", "59.23") into cents, or null. */
-export function parseDollarsToCents(text: string): number | null {
-  const t = text.trim().replace(/[$,]/g, "");
-  if (!t) return null;
-  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
-  const [whole = "0", frac = ""] = t.split(".");
-  return Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, "0") || "0", 10);
-}
-
-/** Signed variant for refund offsets: "-608", "−608.00" → -60800. */
-export function parseSignedDollarsToCents(text: string): number | null {
-  const t = text.trim().replace(/−/g, "-");
-  if (!t) return null;
-  const negative = t.startsWith("-");
-  const cents = parseDollarsToCents(negative ? t.slice(1) : t);
-  if (cents === null) return null;
-  return negative ? -cents : cents;
-}
-
-export function centsToDollarInput(cents: number): string {
-  return (cents / 100).toFixed(2);
-}
-
-export function currentMonth(): string {
-  const now = new Date();
-  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
-}
-
-export function todayDate(): string {
-  const now = new Date();
-  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
-}
-
-export function shiftMonth(month: string, delta: number): string {
-  const [y = 1970, m = 1] = month.split("-").map(Number);
-  const d = new Date(y, m - 1 + delta, 1);
-  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
-}
-
-export function monthLabel(month: string): string {
-  const [y = "", m = ""] = month.split("-");
-  return `${y} 年 ${Number.parseInt(m, 10)} 月`;
-}
-
-/** Days elapsed in the month counting today when it is the current month. */
-export function daysElapsed(month: string): number {
-  const now = new Date();
-  const [y = 1970, m = 1] = month.split("-").map(Number);
-  const daysIn = new Date(y, m, 0).getDate();
-  if (now.getFullYear() === y && now.getMonth() + 1 === m) return now.getDate();
-  if (new Date(y, m - 1, 1) > now) return 0;
-  return daysIn;
-}
-
-export function daysInMonth(month: string): number {
-  const [y = 1970, m = 1] = month.split("-").map(Number);
-  return new Date(y, m, 0).getDate();
-}
-
-export function weekdayOf(dateStr: string): number {
-  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
-  return new Date(y, m - 1, d).getDay();
-}
-
-export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];
-
-// ---------- category display metadata (redesign spec §2) ----------
-//
-// The taxonomy itself is unchanged (the lists above are the source of
-// truth); this only adds the Chinese display name, icon-tile color, and
-// lucide icon name used by the new UI.
-
-export type CategoryMeta = { zh: string; color: string; icon: string };
-
-export const CATEGORY_META: Record<string, CategoryMeta> = {
-  // Neon palette (P1-8): one iOS system-color set shared by icons,
-  // bars and the heatmap. Icon tiles use the color at 18% opacity.
-  Housing: { zh: "居住", color: "#0A84FF", icon: "home" },
-  Groceries: { zh: "买菜", color: "#34C759", icon: "cart" },
-  Dining: { zh: "餐饮", color: "#FF9F0A", icon: "utensils" },
-  "酒水": { zh: "酒水", color: "#AC8E68", icon: "wine" },
-  Transport: { zh: "交通", color: "#64D2FF", icon: "car" },
-  "Utilities & Subs": { zh: "账单与订阅", color: "#5AC8FA", icon: "zap" },
-  Shopping: { zh: "购物", color: "#BF5AF2", icon: "bag" },
-  Health: { zh: "医疗", color: "#FF6961", icon: "pill" },
-  Travel: { zh: "旅行", color: "#00C7BE", icon: "plane" },
-  Entertainment: { zh: "娱乐", color: "#FF375F", icon: "clapper" },
-  "Kids & Education": {
-    zh: "育儿教育",
-    color: "#5E5CE6",
-    icon: "graduation",
-  },
-  "人情往来": { zh: "人情往来", color: "#FFD60A", icon: "gift" },
-  "生意支出": { zh: "生意支出", color: "#0A84FF", icon: "briefcase" },
-  "其他": { zh: "其他", color: "#8E8E93", icon: "tag" },
-  Uncategorized: { zh: "未分类", color: "#8E8E93", icon: "tag" },
-  Salary: { zh: "工资", color: "#30D158", icon: "briefcase" },
-  "Other Income": { zh: "其他收入", color: "#FFD60A", icon: "coins" },
-  "Internal Transfer": { zh: "转账", color: "#8E8E93", icon: "repeat" },
-};
-
-export function categoryMeta(category: string): CategoryMeta {
-  return (
-    CATEGORY_META[category] ?? { zh: "", color: "#8E8E93", icon: "tag" }
-  );
-}
-
-/** Pure-Chinese display name (买菜 / 账单与订阅 / 育儿教育 …). The
- * canonical English key stays in the data and remains a search alias
- * server-side; it never shows in the UI. User-created categories show
- * their own name as-is. */
-export function categoryLabel(category: string): string {
-  const meta = categoryMeta(category);
-  if (meta.zh) return meta.zh;
-  return category;
-}
-
-/** "2026-12" → "2026年12月" */
-export function monthTitle(month: string): string {
-  const [y = "", m = ""] = month.split("-");
-  return `${y}年${Number.parseInt(m, 10)}月`;
-}
-
-/** "2026-12" → "12月" */
-export function monthShort(month: string): string {
-  const [, m = ""] = month.split("-");
-  return `${Number.parseInt(m, 10)}月`;
-}
-
-/** Days left in the month NOT counting today (spec §5.7 denominator).
- * Past months: 0. Future months: the whole month. */
-export function daysRemainingExcludingToday(month: string): number {
-  const now = new Date();
-  const [y = 1970, m = 1] = month.split("-").map(Number);
-  const total = new Date(y, m, 0).getDate();
-  if (now.getFullYear() === y && now.getMonth() + 1 === m) {
-    return total - now.getDate();
-  }
-  if (new Date(y, m - 1, 1) > now) return total;
-  return 0;
-}
-
-/** Categories whose cap is a fixed bill paid in one go (rent/mortgage,
- * utilities & subscriptions, kids' tuition & lessons). Reaching the
- * cap there means "paid", not "about to overspend", so the bar never
- * turns orange for them — only a real overspend is red. */
-export const FIXED_BUDGET_CATEGORIES: ReadonlySet<string> = new Set([
-  "Housing",
-  "Utilities & Subs",
-  "Kids & Education",
-]);
-
-export function isFixedBudgetCategory(category: string): boolean {
-  return FIXED_BUDGET_CATEGORIES.has(category);
-}
-
-/** True when a fixed category has essentially reached its cap without
- * exceeding it — the bill is paid off for the month. */
-export function isBudgetPaidOff(
-  category: string,
-  spentCents: number,
-  limitCents: number,
-): boolean {
-  return (
-    isFixedBudgetCategory(category) &&
-    limitCents > 0 &&
-    spentCents <= limitCents &&
-    spentCents >= limitCents * 0.99
-  );
-}
-
-/** Budget health color: <75% green, 75–100% orange, >100% red — except
- * fixed-bill categories (see above), which go neutral grey as they
- * approach the cap and green once paid off; only overspend is red.
- * Shared by the budget page, overview bars, drill-down and the ring. */
-export function budgetBarColor(
-  spentCents: number,
-  limitCents: number,
-  category?: string,
-): string {
-  if (limitCents <= 0) return "var(--positive)";
-  const ratio = spentCents / limitCents;
-  if (ratio > 1) return "var(--expense)";
-  if (category && isFixedBudgetCategory(category)) {
-    if (ratio >= 0.99) return "var(--positive)";
-    if (ratio >= 0.75) return "var(--tertiary)";
-    return "var(--positive)";
-  }
-  if (ratio >= 0.75) return "var(--warn)";
-  return "var(--positive)";
-}
-
-/** True only for the calendar month containing today — time-progress
- * ticks/dots render only then (a past month has no "today" on it). */
-export function isCurrentMonth(month: string): boolean {
-  return month === currentMonth();
-}
-
-/** Fraction of the month already elapsed (today included), 0–1 —
- * the white time-progress tick on budget bars and the ring dot. */
-export function monthTimeProgress(month: string): number {
-  const total = daysInMonth(month);
-  if (total <= 0) return 0;
-  return Math.max(0, Math.min(1, daysElapsed(month) / total));
-}
-
-type SplitTx = {
-  subcategory: string;
-  lineItems: readonly { subcategory: string }[];
-};
-
-/** How a transaction's subcategory reads in list subtitles:
- * several distinct line-item subcategories → "" (the list shows the
- * category alone; the split itself is visible in the grouped detail);
- * one → that subcategory; none → the row subcategory or "". */
-export function splitLabel(tx: SplitTx): string {
-  const distinct = [
-    ...new Set(
-      tx.lineItems.map((i) => i.subcategory).filter((s) => s !== ""),
-    ),
-  ];
-  if (distinct.length >= 2) return "";
-  if (distinct.length === 1) {
-    const only = distinct[0] ?? "";
-    if (only !== TAX_SUBCATEGORY) return only;
-    return tx.subcategory || only;
-  }
-  return tx.subcategory;
-}
-
-export type LineItemGroup = {
-  subcategory: string;
-  items: LineItem[];
-  subtotal: number;
-};
-
-/** Line items grouped by subcategory in first-appearance order (the
- * 税费 items form their own group like any other), each group carrying
- * its subtotal — the shape the transaction detail renders: a group
- * subtitle, then the things bought under it. Items without a
- * subcategory group under 待细分. */
-export function groupLineItems(items: readonly LineItem[]): LineItemGroup[] {
-  const order: string[] = [];
-  const map = new Map<string, LineItem[]>();
-  for (const item of items) {
-    const key = item.subcategory || "待细分";
-    if (!map.has(key)) {
-      map.set(key, []);
-      order.push(key);
-    }
-    map.get(key)?.push(item);
-  }
-  return order.map((subcategory) => {
-    const groupItems = map.get(subcategory) ?? [];
-    return {
-      subcategory,
-      items: groupItems,
-      subtotal: groupItems.reduce((s, i) => s + i.amountCents, 0),
-    };
-  });
-}
-
-/** "× 2 · 单价 $3.50" style meta for one line item; "" when the receipt
- * recorded neither a quantity nor a unit price. */
-export function lineItemMeta(item: LineItem): string {
-  const parts: string[] = [];
-  if (item.quantity !== undefined) parts.push(`× ${item.quantity}`);
-  if (item.unitPriceCents !== undefined)
-    parts.push(`单价 ${fmtMoney(item.unitPriceCents)}`);
-  return parts.join(" · ");
-}
-
-/** "12月11日 周五" style group heading for a YYYY-MM-DD date. */
-export function dayHeading(dateStr: string): string {
-  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
-  const wd = WEEKDAY_LABELS[new Date(y, m - 1, d).getDay()] ?? "";
-  return `${m}月${d}日 周${wd}`;
-}
-
-export function isToday(dateStr: string): boolean {
-  return dateStr === todayDate();
-}
-
-// ---------- refund offset pairs ----------
-//
-// A refund is a negative expense in the same category/subcategory as
-// the original purchase, never income. When the two legs are both in
-// view they form a pair the UI can fold/grey as
-// 「已全额退款 · 净额 $0」 while keeping both original rows reachable.
-
-export type RefundPairTx = {
-  id: number;
-  type: string;
-  amountCents: number;
-  merchant: string;
-  category: string;
-  subcategory: string;
-  date: string;
-  note: string;
-};
-
-export type RefundPair<T extends RefundPairTx> = {
-  key: string;
-  positive: T;
-  negative: T;
-};
-
-function dateDistanceDays(a: string, b: string): number {
-  const [ay = 1970, am = 1, ad = 1] = a.split("-").map(Number);
-  const [by = 1970, bm = 1, bd = 1] = b.split("-").map(Number);
-  return Math.abs(
-    Math.round(
-      (Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000,
-    ),
-  );
-}
-
-export function findRefundPairs<T extends RefundPairTx>(
-  items: readonly T[],
-): { pairs: RefundPair<T>[]; pairedIds: Set<number> } {
-  const positives = items.filter(
-    (t) => t.type === "expense" && t.amountCents > 0,
-  );
-  const negatives = items.filter(
-    (t) => t.type === "expense" && t.amountCents < 0,
-  );
-  const usedPositiveIds = new Set<number>();
-  const pairs: RefundPair<T>[] = [];
-
-  for (const negative of negatives) {
-    const refundSignal = /退款|冲销|refund|reversal|credit memo/i.test(
-      negative.note,
-    );
-    const candidates = positives
-      .filter((positive) => {
-        if (usedPositiveIds.has(positive.id)) return false;
-        if (positive.amountCents !== -negative.amountCents) return false;
-        if (
-          positive.merchant.trim().toLowerCase() !==
-          negative.merchant.trim().toLowerCase()
-        ) {
-          return false;
-        }
-        if (positive.category !== negative.category) return false;
-        if (positive.subcategory !== negative.subcategory) return false;
-        if (dateDistanceDays(positive.date, negative.date) > 62) return false;
-        if (refundSignal) return true;
-        // Without an explicit refund word, require a shared distinctive
-        // latin token (e.g. Aquakids) so equal amounts do not fold by
-        // coincidence.
-        const tokens = (text: string) =>
-          new Set(
-            text
-              .toLowerCase()
-              .split(/[^a-z0-9]+/)
-              .filter(
-                (w) =>
-                  w.length >= 4 &&
-                  !["club", "club", "member", "charge"].includes(w),
-              ),
-          );
-        const positiveTokens = tokens(`${positive.merchant} ${positive.note}`);
-        const negativeTokens = tokens(`${negative.merchant} ${negative.note}`);
-        return [...negativeTokens].some((w) => positiveTokens.has(w));
-      })
-      .sort(
-        (a, b) =>
-          dateDistanceDays(a.date, negative.date) -
-          dateDistanceDays(b.date, negative.date),
-      );
-    const positive = candidates[0];
-    if (!positive) continue;
-    usedPositiveIds.add(positive.id);
-    pairs.push({
-      key: `refund-${positive.id}-${negative.id}`,
-      positive,
-      negative,
-    });
-  }
-
-  const pairedIds = new Set<number>();
-  for (const pair of pairs) {
-    pairedIds.add(pair.positive.id);
-    pairedIds.add(pair.negative.id);
-  }
-  return { pairs, pairedIds };
-}
+export {
+  EXPENSE_CATEGORIES,
+  INCOME_CATEGORIES,
+  TRANSFER_CATEGORY,
+  categoriesForType,
+  SUBCATEGORIES,
+  TAX_SUBCATEGORY,
+  subcategoriesForCategory,
+  classifyLineItem,
+  suggestSubcategory,
+  specificContentSuggestion,
+  suggestExpenseCategory,
+  type TxType,
+  type AccountKind,
+  type ExpenseCategory,
+  type SpecificContentSuggestion,
+} from "../../packages/core/src/constants";
+
+export {
+  ACCOUNT_KIND_LABELS,
+  fmtMoney,
+  parseDollarsToCents,
+  parseSignedDollarsToCents,
+  centsToDollarInput,
+  currentMonth,
+  todayDate,
+  shiftMonth,
+  monthLabel,
+  daysElapsed,
+  daysInMonth,
+  weekdayOf,
+  WEEKDAY_LABELS,
+  CATEGORY_META,
+  categoryMeta,
+  categoryLabel,
+  monthTitle,
+  monthShort,
+  daysRemainingExcludingToday,
+  FIXED_BUDGET_CATEGORIES,
+  isFixedBudgetCategory,
+  isBudgetPaidOff,
+  budgetBarColor,
+  isCurrentMonth,
+  monthTimeProgress,
+  splitLabel,
+  groupLineItems,
+  lineItemMeta,
+  dayHeading,
+  isToday,
+  findRefundPairs,
+  type LineItem,
+  type CategoryMeta,
+  type LineItemGroup,
+  type RefundPairTx,
+  type RefundPair,
+} from "../../packages/core/src/ledger";
diff --git a/packages/core/package.json b/packages/core/package.json
new file mode 100644
index 0000000..df9d0f1
--- /dev/null
+++ b/packages/core/package.json
@@ -0,0 +1,13 @@
+{
+  "name": "@jledger/core",
+  "private": true,
+  "type": "module",
+  "exports": "./src/index.ts",
+  "scripts": {
+    "typecheck": "tsc --noEmit"
+  },
+  "devDependencies": {
+    "@types/bun": "1.4.2",
+    "typescript": "5.6.3"
+  }
+}
diff --git a/packages/core/src/constants.ts b/packages/core/src/constants.ts
new file mode 100644
index 0000000..6c33a15
--- /dev/null
+++ b/packages/core/src/constants.ts
@@ -0,0 +1,906 @@
+// Shared ledger constants: the base category taxonomy and account kinds.
+// The category list is user-mandated — do not add synonyms or extra buckets.
+// Neon scheme (approved 2026-12-13): kids' education is its own expense
+// category; club spending is classified by what was bought (lessons, dues,
+// dining, clothing), with the merchant dimension carrying the club total.
+// 酒水 stays a top-level category and school lunch provider stays Dining · 孩子午餐.
+
+export const EXPENSE_CATEGORIES = [
+  "Housing",
+  "Groceries",
+  "Dining",
+  "酒水",
+  "Transport",
+  "Utilities & Subs",
+  "Shopping",
+  "Health",
+  "Travel",
+  "Entertainment",
+  "Kids & Education",
+  "Uncategorized",
+] as const;
+
+export const INCOME_CATEGORIES = ["Salary", "Other Income"] as const;
+
+export const TRANSFER_CATEGORY = "Internal Transfer";
+
+export const ALL_CATEGORIES = [
+  ...EXPENSE_CATEGORIES,
+  ...INCOME_CATEGORIES,
+  TRANSFER_CATEGORY,
+] as const;
+
+export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
+export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
+export type Category = (typeof ALL_CATEGORIES)[number];
+
+export const TX_TYPES = ["expense", "income", "transfer"] as const;
+export type TxType = (typeof TX_TYPES)[number];
+
+export function categoriesForType(type: TxType): readonly string[] {
+  if (type === "expense") return EXPENSE_CATEGORIES;
+  if (type === "income") return INCOME_CATEGORIES;
+  return [TRANSFER_CATEGORY];
+}
+
+// ---------- subcategory taxonomy (layer 2) ----------
+//
+// Fixed subcategory list per category. Empty string means "not yet
+// subcategorized" and is always allowed. A transaction whose line items
+// span several subcategories keeps subcategory="" at the row level; the
+// per-subcategory totals are then computed from its line items.
+
+export const SUBCATEGORIES: Record<string, readonly string[]> = {
+  Housing: ["房租/房贷", "物业/地税", "维修", "家具家电"],
+  Groceries: [
+    "肉类",
+    "蔬菜水果",
+    "主食粮油",
+    "调料干货",
+    "零食饮料",
+    "熟食",
+    "乳制品",
+    "冷冻食品",
+    "其他食材",
+  ],
+  Dining: ["正餐", "快餐", "咖啡奶茶", "外卖", "小吃甜点", "孩子午餐"],
+  "酒水": ["啤酒", "葡萄酒", "烈酒", "其他酒水"],
+  Transport: ["油费/充电", "停车", "公共交通", "维修保养", "罚单", "保险/牌照"],
+  "Utilities & Subs": ["水电燃气", "网络/手机", "订阅服务", "其他账单", "银行手续费与罚金"],
+  Shopping: ["衣物", "家居日用", "电子产品", "孩子用品", "运动户外", "个护美容", "其他购物", "儿童服饰"],
+  Health: ["药品", "门诊/牙科", "保险", "健身"],
+  Travel: ["机票", "住宿", "交通", "餐饮", "门票活动"],
+  Entertainment: ["电影/演出", "游戏", "书影音", "其他娱乐", "俱乐部会费", "活动与社交"],
+  "Kids & Education": ["学费与托育", "课外班与私教", "营地项目", "校园餐饮与杂费"],
+  Uncategorized: [],
+  Salary: ["工资", "奖金"],
+  "Other Income": ["退款", "利息", "其他"],
+  "Internal Transfer": [],
+};
+
+/** Extra subcategory allowed on line items only (receipt tax line). */
+export const TAX_SUBCATEGORY = "税费";
+
+export function subcategoriesForCategory(category: string): readonly string[] {
+  return SUBCATEGORIES[category] ?? [];
+}
+
+export function isValidSubcategory(category: string, subcategory: string): boolean {
+  if (subcategory === "") return true;
+  return subcategoriesForCategory(category).includes(subcategory);
+}
+
+export function isValidLineItemSubcategory(
+  category: string,
+  subcategory: string,
+): boolean {
+  if (subcategory === TAX_SUBCATEGORY) return true;
+  return isValidSubcategory(category, subcategory);
+}
+
+// ---------- subcategory suggestion ----------
+//
+// Keyword rules over a line-item name (receipt line) or a whole
+// transaction's merchant+note. Used only as a default; an explicitly
+// chosen subcategory is never overridden. No confident match = "".
+
+const GROCERY_ITEM_RULES: [readonly string[], string][] = [
+  [["凉皮", "熟食", "烤鸭", "烧腊", "卤味", "sesame paste noodle", "noodle special"], "熟食"],
+  [["大米", "面包", "面条", "面粉", "馒头", "rice", "bread", "brioche", "flour", "pasta", "面包酱", "toast spread"], "主食粮油"],
+  [["排骨", "猪筒骨", "猪肉", "牛肉", "鸡肉", "羊肉", "鱼", "虾", "海鲜", "肉", "pork", "beef", "chicken", "lamb", "salmon", "spare rib", "leg bone"], "肉类"],
+  [["豆芽", "秋葵", "西葫芦", "莲藕", "蔬菜", "水果", "苹果", "香蕉", "橙", "瓜", "菜", "葱", "姜", "蒜", "beansprout", "bean sprout", "okra", "zucchini", "lotus root", "vegetable", "fruit"], "蔬菜水果"],
+  [["八角", "调料", "酱油", "醋", "盐", "糖", "香料", "star anise", "spice", "soy sauce"], "调料干货"],
+  [["牛奶", "酸奶", "奶酪", "芝士", "黄油", "鸡蛋", "milk", "yogurt", "cheese", "butter", "egg"], "乳制品"],
+  [["冷冻", "速冻", "frozen", "冰淇淋", "ice cream"], "冷冻食品"],
+  [["零食", "薯片", "饼干", "糖果", "巧克力", "饮料", "可乐", "果汁", "snack", "chips", "cookie", "candy", "chocolate", "juice", "soda"], "零食饮料"],
+];
+
+const DINING_ITEM_RULES: [readonly string[], string][] = [
+  [["kidssential", "lunch program", "学校午餐", "孩子午餐"], "孩子午餐"],
+  // Sweet / snack items before the generic fries rule: club restaurant
+  // sweet fries and cheese crackers are 小吃甜点, not 快餐.
+  [["sweet fries", "cheese crackers", "yogurt parfait", "蛋糕", "甜点", "马卡龙", "macaron", " pastry", "pastry", "croissant", "可颂", "饼干", "cookie", "cracker", "parfait"], "小吃甜点"],
+  [["咖啡", "奶茶", "coffee", "latte", "cappuccino", "espresso", "bubble tea", "果汁", "juice"], "咖啡奶茶"],
+  [["chicken fingers", "butter pasta", "正餐", "午餐", "晚餐", "lunch", "dinner"], "正餐"],
+  [["汉堡", "burger", "wrap", "卷饼", "炸鸡", "fried chicken", "hot dog", "热狗", "薯条", "fries", "披萨", "pizza"], "快餐"],
+];
+
+const SHOPPING_ITEM_RULES: [readonly string[], string][] = [
+  // Children's clothing has its own subcategory (Neon scheme); it wins
+  // over the generic kids-goods and sports rules below.
+  [["儿童服饰", "儿童服装", "孩子衣服", "孩子鞋", "儿童鞋", "kids sweatpant", "kids sweater", "kids clothing", "children's clothing", "childrens clothing", "kids shoes", "children shoes"], "儿童服饰"],
+  [["滑雪", "ski", "snowboard", "雪板", "雪镜", "头盔"], "运动户外"],
+  [["耳机", "手机", "电脑", "平板", "充电器", "headphone", "phone", "laptop", "tablet", "charger"], "电子产品"],
+  [["宝宝", "儿童", "婴儿", "kids", "baby", "尿布", "奶粉"], "孩子用品"],
+];
+
+const KIDS_EDUCATION_ITEM_RULES: [readonly string[], string][] = [
+  [["营地", "夏令营", "冬令营", "春令营", "day camp", "summer camp", "march break camp", "camp program"], "营地项目"],
+  [["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "preschool", "nursery school"], "学费与托育"],
+  [["校园餐饮", "校内餐饮", "学校餐费", "meal plan", "campus dining", "school fees", "校园杂费"], "校园餐饮与杂费"],
+  [["课外班", "兴趣班", "私教", "半私教", "补习", "aquakids", "滑冰", "合唱", "游泳", "钢琴", "舞蹈", "足球课", "篮球课", "网球课", "skating", "learn to skate", "little blades", "choir", "swim", "lesson", "tutoring", "private lesson", "semi-private"], "课外班与私教"],
+];
+
+const ENTERTAINMENT_ITEM_RULES: [readonly string[], string][] = [
+  [["俱乐部会费", "会费", "dues", "membership dues", "club dues"], "俱乐部会费"],
+  [["活动与社交", "elsa", "outdoor skate", "social event", "club event", "俱乐部活动", "社交活动"], "活动与社交"],
+  [["电影", "演出", "movie", "cinema", "concert"], "电影/演出"],
+  [["彩票", "lotto", "olg", "游戏", "game"], "游戏"],
+  [["书", "音乐", "book", "music"], "书影音"],
+];
+
+const UTILITIES_ITEM_RULES: [readonly string[], string][] = [
+  [["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "dishonoured", "dishonored"], "银行手续费与罚金"],
+  [["订阅", "subscription", "月费", "会员"], "订阅服务"],
+  [["水电", "燃气", "hydro", "electric", "gas bill", "water bill"], "水电燃气"],
+  [["网络", "手机", "宽带", "internet", "mobile", "rogers", "bell", "telus"], "网络/手机"],
+];
+
+const ALCOHOL_ITEM_RULES: [readonly string[], string][] = [
+  [["啤酒", "beer", "lager", "ale"], "啤酒"],
+  [["葡萄酒", "红酒", "白葡萄酒", "wine", "rosé", "rose wine"], "葡萄酒"],
+  [["威士忌", "whisky", "whiskey", "白酒", "伏特加", "vodka", "金酒", "朗姆", "rum", "龙舌兰", "tequila"], "烈酒"],
+];
+
+const LINE_ITEM_RULES_BY_CATEGORY: Record<string, [readonly string[], string][]> = {
+  Groceries: GROCERY_ITEM_RULES,
+  Dining: DINING_ITEM_RULES,
+  Shopping: SHOPPING_ITEM_RULES,
+  "酒水": ALCOHOL_ITEM_RULES,
+  "Kids & Education": KIDS_EDUCATION_ITEM_RULES,
+  Entertainment: ENTERTAINMENT_ITEM_RULES,
+  "Utilities & Subs": UTILITIES_ITEM_RULES,
+};
+
+export function classifyLineItem(nameInput: string, category: string): string {
+  const name = nameInput.trim().toLowerCase();
+  if (!name) return "";
+  if (name === "hst" || name === "tax" || name === "税" || name.includes("税费")) {
+    return TAX_SUBCATEGORY;
+  }
+  const rules = LINE_ITEM_RULES_BY_CATEGORY[category];
+  if (!rules) return "";
+  for (const [words, sub] of rules) {
+    if (words.some((w) => name.includes(w))) return sub;
+  }
+  return "";
+}
+
+const SUBCATEGORY_KEYWORD_RULES: Record<string, [readonly string[], string][]> = {
+  Dining: [
+    // school lunch provider is the kids' school lunch program (user-confirmed);
+    // "kidssential" stem covers school lunch provider / school lunch provider spellings.
+    // It stays Dining · 孩子午餐 under the Neon scheme — never moved to
+    // Kids & Education.
+    [["kidssential", "lunch program", "学校午餐", "孩子午餐"], "孩子午餐"],
+    [["sweet fries", "cheese crackers", "yogurt parfait", "甜点", "蛋糕", "小吃", "bakery", "面包房", "ladurée", "laduree", "patisserie", "马卡龙", "macaron", "cracker", "parfait"], "小吃甜点"],
+    [["咖啡", "奶茶", "coffee", "cafe", "café", "tim hortons", "starbucks", "茶饮", "果汁", "juice"], "咖啡奶茶"],
+    [["外卖", "delivery", "uber eats", "doordash", "饭团"], "外卖"],
+    [["快餐", "汉堡", "炸鸡", "burger", "mcdonald", "kfc", "hot dog", "热狗", "food court"], "快餐"],
+    [["chicken fingers", "butter pasta", "午饭", "晚饭", "午餐", "晚餐", "早餐", "正餐", "lunch", "dinner", "breakfast", "餐厅", "餐馆", "restaurant", "intersections"], "正餐"],
+  ],
+  "Kids & Education": [
+    [["营地", "夏令营", "冬令营", "春令营", "day camp", "summer camp", "march break camp", "camp program"], "营地项目"],
+    [["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "preschool", "nursery school"], "学费与托育"],
+    [["校园餐饮", "校内餐饮", "学校餐费", "meal plan", "campus dining", "school fees", "校园杂费"], "校园餐饮与杂费"],
+    [["课外班", "兴趣班", "私教", "半私教", "补习", "aquakids", "滑冰", "合唱", "游泳", "钢琴", "舞蹈", "足球课", "篮球课", "网球课", "skating", "learn to skate", "little blades", "choir", "swim", "lesson", "tutoring", "private lesson", "semi-private", "课程"], "课外班与私教"],
+  ],
+  "酒水": [
+    [["啤酒", "beer"], "啤酒"],
+    [["葡萄酒", "红酒", "白葡萄酒", "wine"], "葡萄酒"],
+    [["白酒", "威士忌", "伏特加", "烈酒", "whisky", "vodka", "liquor"], "烈酒"],
+    [["lcbo", "beer store", "酒水", "酒类"], "其他酒水"],
+  ],
+  "Utilities & Subs": [
+    // Bank penalties stay visible as their own subcategory (Neon scheme)
+    // instead of disappearing into subscriptions or club dues.
+    [["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "dishonoured", "dishonored", "罚金"], "银行手续费与罚金"],
+    [["订阅", "subscription", "月费", "会员"], "订阅服务"],
+    [["水电", "燃气", "hydro", "electric", "gas bill", "water bill"], "水电燃气"],
+    [["网络", "手机", "宽带", "internet", "mobile", "rogers", "bell", "telus"], "网络/手机"],
+  ],
+  Entertainment: [
+    [["俱乐部会费", "会费", "dues", "membership dues", "club dues"], "俱乐部会费"],
+    [["活动与社交", "elsa", "outdoor skate", "social event", "club event", "俱乐部活动", "社交活动"], "活动与社交"],
+    [["电影", "演出", "movie", "cinema", "concert"], "电影/演出"],
+    [["彩票", "lotto", "olg", "游戏", "game"], "游戏"],
+    [["书", "音乐", "book", "music"], "书影音"],
+  ],
+  Health: [
+    [["药", "pharmacy", "shoppers drug"], "药品"],
+    [["牙科", "门诊", "诊所", "dental", "clinic", "doctor"], "门诊/牙科"],
+    [["健身", "gym", "fitness"], "健身"],
+    [["保险", "insurance"], "保险"],
+  ],
+  Travel: [
+    [["机票", "flight", "airline", "air canada"], "机票"],
+    [["酒店", "住宿", "hotel", "airbnb"], "住宿"],
+    [["门票", "ticket", "pass"], "门票活动"],
+  ],
+  Transport: [
+    [["停车", "parking"], "停车"],
+    [["罚单", "ticket", "fine"], "罚单"],
+    [["维修", "保养", "repair", "maintenance"], "维修保养"],
+    [["油费", "加油", "充电", "gas", "fuel", "charging", "chargepoint"], "油费/充电"],
+    [["公交", "地铁", "ttc", "presto", "transit"], "公共交通"],
+    [["保险", "牌照", "insurance", "licence", "license"], "保险/牌照"],
+  ],
+  Shopping: [
+    [["儿童服饰", "儿童服装", "孩子衣服", "孩子鞋", "儿童鞋", "club gear", "kids sweatpant", "kids sweater", "kids clothing", "children's clothing", "childrens clothing", "kids shoes", "children shoes"], "儿童服饰"],
+    [["孩子", "儿童", "宝宝", "kids", "baby"], "孩子用品"],
+    [["运动", "滑雪", "户外", "decathlon", "迪卡侬", "sports"], "运动户外"],
+    [["电子", "手机", "电脑", "耳机", "electronics"], "电子产品"],
+    [["衣物", "衣服", "鞋", "clothing", "shoes"], "衣物"],
+    [["家居", "家具", "日用", "home"], "家居日用"],
+  ],
+  Housing: [
+    [["房租", "房贷", "rent", "mortgage"], "房租/房贷"],
+    [["物业", "地税", "property tax", "condo fee"], "物业/地税"],
+    [["维修", "repair"], "维修"],
+    [["家具", "家电", "furniture", "appliance"], "家具家电"],
+  ],
+};
+
+export function suggestSubcategory(
+  category: string,
+  merchantInput: string,
+  noteInput: string,
+): string {
+  const rules = SUBCATEGORY_KEYWORD_RULES[category];
+  if (!rules) return "";
+  const combined = `${merchantInput} ${noteInput}`.trim().toLowerCase();
+  for (const [words, sub] of rules) {
+    if (words.some((w) => combined.includes(w))) return sub;
+  }
+  return "";
+}
+
+// ---------- smart category suggestion ----------
+//
+// Keyword rules over merchant + note, used ONLY as a default when no
+// category was explicitly chosen (callers pass "Uncategorized" or omit
+// the category). An explicit category is never overridden. When no rule
+// matches, the suggestion is null and the entry stays Uncategorized /
+// in the review inbox — no hard guessing.
+
+const ALCOHOL_KEYWORDS = [
+  "lcbo",
+  "beer store",
+  "liquor",
+  "winery",
+  "brewery",
+  "wine",
+  "beer",
+  "酒庄",
+  "酒水",
+  "酒类",
+  "啤酒",
+  "葡萄酒",
+  "红酒",
+  "白酒",
+  "洋酒",
+] as const;
+
+const DINING_MERCHANT_KEYWORDS = [
+  "tim hortons",
+  "ladurée",
+  "laduree",
+  "kidssential",
+  "restaurant",
+  "cafe",
+  "café",
+  "coffee",
+  "bakery",
+  "餐厅",
+  "餐馆",
+  "咖啡",
+] as const;
+
+const GROCERY_MERCHANT_KEYWORDS = [
+  "freshway",
+  "foodmart",
+  "grocery",
+  "groceries",
+  "supermarket",
+  "超市",
+  "菜市场",
+] as const;
+
+/** Note phrases for the kids' school lunch program (school lunch provider):
+ * a strong, high-confidence Dining · 孩子午餐 signal on their own. */
+const KIDS_LUNCH_NOTE_KEYWORDS = ["lunch program", "学校午餐", "孩子午餐"] as const;
+/** Note phrases that clearly mean eating out / takeout. */
+const DINING_NOTE_STRONG = ["food court", "热狗", "hot dog", "外卖", "餐饮"] as const;
+/** Note phrases that clearly mean buying ingredients. */
+const GROCERY_NOTE_KEYWORDS = ["买菜", "食材", "超市", "菜市场"] as const;
+/** Generic meal words, weakest signal. */
+const DINING_NOTE_GENERIC = [
+  "lunch",
+  "dinner",
+  "breakfast",
+  "午餐",
+  "晚餐",
+  "早餐",
+  "午饭",
+  "晚饭",
+] as const;
+
+function includesAny(text: string, words: readonly string[]): boolean {
+  return words.some((w) => text.includes(w));
+}
+
+export type SpecificContentSuggestion = {
+  category: ExpenseCategory;
+  subcategory: string;
+  basis: string;
+};
+
+const BANK_FEE_KEYWORDS = [
+  "银行手续费",
+  "退票费",
+  "return item charge",
+  "nsf",
+  "non-sufficient",
+  "overdraft fee",
+  "bank fee",
+  "dishonoured",
+  "dishonored",
+] as const;
+
+const KIDS_COURSE_KEYWORDS = [
+  "课外班",
+  "兴趣班",
+  "私教",
+  "半私教",
+  "补习",
+  "aquakids",
+  "tutoring",
+  "private lesson",
+  "semi-private",
+  "learn to skate",
+  "beginner skating",
+  "little blades",
+  "junior choir",
+] as const;
+
+const CHILD_CONTEXT_KEYWORDS = [
+  "child",
+  "child",
+  "孩子",
+  "儿童",
+  "kids",
+  "children",
+  "junior",
+  "little blades",
+  "aquakids",
+] as const;
+
+const COURSE_CONTEXT_KEYWORDS = [
+  ...KIDS_COURSE_KEYWORDS,
+  "课程",
+  "滑冰课",
+  "合唱课",
+  "游泳课",
+  "钢琴课",
+  "舞蹈课",
+  "足球课",
+  "篮球课",
+  "网球课",
+  "lesson",
+  "class",
+  "classes",
+  "choir",
+  "skating",
+  "swim",
+] as const;
+
+/**
+ * Content-first rules from the Neon scheme. A multi-purpose merchant
+ * such as membership club must never be classified by merchant alone:
+ * children's lessons, club dues, bank penalties, the club restaurant
+ * restaurant, and Club Gear clothing each land in a different
+ * category, while the merchant dimension still totals the club.
+ * These rules therefore outrank a learned blanket merchant rule in
+ * the smart suggestion engine. school lunch provider is the explicit
+ * exception that stays Dining · 孩子午餐.
+ */
+export function specificContentSuggestion(
+  merchantInput: string,
+  noteInput: string,
+  amountCents?: number,
+): SpecificContentSuggestion | null {
+  const merchant = merchantInput.trim().toLowerCase();
+  const note = noteInput.trim().toLowerCase();
+  const combined = `${merchant} ${note}`;
+  const club =
+    merchant.includes("club") || combined.includes("membership club");
+
+  if (
+    merchant.includes("kidssential") ||
+    includesAny(note, KIDS_LUNCH_NOTE_KEYWORDS)
+  ) {
+    return {
+      category: "Dining",
+      subcategory: "孩子午餐",
+      basis: "school lunch provider 保持餐饮 · 孩子午餐",
+    };
+  }
+
+  if (combined.includes("club gear")) {
+    return {
+      category: "Shopping",
+      subcategory: "儿童服饰",
+      basis: "Club Gear 孩子衣服归购物 · 儿童服饰",
+    };
+  }
+
+  if (combined.includes("intersections")) {
+    return {
+      category: "Dining",
+      subcategory:
+        suggestSubcategory("Dining", merchantInput, noteInput) || "正餐",
+      basis: "club restaurant 餐饮归餐饮",
+    };
+  }
+
+  const bankFee = includesAny(combined, BANK_FEE_KEYWORDS);
+  const clubDues =
+    /\bdues\b/.test(combined) ||
+    combined.includes("俱乐部会费") ||
+    ((club || combined.includes("club") || combined.includes("俱乐部")) &&
+      (combined.includes("会费") || combined.includes("membership")));
+  if (bankFee && clubDues) {
+    // A combined dues + returned-payment entry should be split by the
+    // caller; if it arrives as one row, the amount tells which part
+    // dominates (a $50 return charge vs. the monthly dues).
+    const absAmount = Math.abs(amountCents ?? 0);
+    if (absAmount > 0 && absAmount <= 10000) {
+      return {
+        category: "Utilities & Subs",
+        subcategory: "银行手续费与罚金",
+        basis: "银行退票费单独归账单与订阅 · 银行手续费与罚金",
+      };
+    }
+    return {
+      category: "Entertainment",
+      subcategory: "俱乐部会费",
+      basis: "俱乐部会费归娱乐 · 俱乐部会费",
+    };
+  }
+  if (bankFee) {
+    return {
+      category: "Utilities & Subs",
+      subcategory: "银行手续费与罚金",
+      basis: "银行退票费归账单与订阅 · 银行手续费与罚金",
+    };
+  }
+  if (clubDues) {
+    return {
+      category: "Entertainment",
+      subcategory: "俱乐部会费",
+      basis: "俱乐部会费归娱乐 · 俱乐部会费",
+    };
+  }
+
+  const clubActivity =
+    combined.includes("elsa") ||
+    combined.includes("outdoor skate") ||
+    combined.includes("活动与社交") ||
+    combined.includes("俱乐部活动") ||
+    combined.includes("社交活动") ||
+    combined.includes("social event") ||
+    combined.includes("club event");
+  const lessonContext = includesAny(combined, [
+    "私教",
+    "半私教",
+    "lesson",
+    "class",
+    "课程",
+    "课外班",
+    "兴趣班",
+  ]);
+  if (clubActivity && !lessonContext) {
+    return {
+      category: "Entertainment",
+      subcategory: "活动与社交",
+      basis: "俱乐部活动归娱乐 · 活动与社交",
+    };
+  }
+
+  const kidsSubcategory = suggestSubcategory(
+    "Kids & Education",
+    merchantInput,
+    noteInput,
+  );
+  const explicitKidsDomain =
+    kidsSubcategory === "营地项目" ||
+    kidsSubcategory === "学费与托育" ||
+    kidsSubcategory === "校园餐饮与杂费";
+  const clubKidsCourse =
+    club &&
+    (includesAny(combined, KIDS_COURSE_KEYWORDS) ||
+      (includesAny(combined, ["skating", "choir", "swim", "滑冰", "合唱", "游泳"]) &&
+        includesAny(combined, CHILD_CONTEXT_KEYWORDS)));
+  const generalKidsCourse =
+    includesAny(combined, CHILD_CONTEXT_KEYWORDS) &&
+    includesAny(combined, COURSE_CONTEXT_KEYWORDS);
+  if (explicitKidsDomain || clubKidsCourse || generalKidsCourse) {
+    return {
+      category: "Kids & Education",
+      subcategory: kidsSubcategory || "课外班与私教",
+      basis: `孩子教育支出归育儿教育 · ${kidsSubcategory || "课外班与私教"}`,
+    };
+  }
+
+  if (
+    includesAny(combined, [
+      "儿童服饰",
+      "儿童服装",
+      "孩子衣服",
+      "孩子鞋",
+      "儿童鞋",
+      "kids sweatpant",
+      "kids sweater",
+      "kids clothing",
+      "children's clothing",
+      "childrens clothing",
+      "kids shoes",
+      "children shoes",
+    ])
+  ) {
+    return {
+      category: "Shopping",
+      subcategory: "儿童服饰",
+      basis: "孩子衣服鞋帽仍归购物 · 儿童服饰",
+    };
+  }
+
+  return null;
+}
+
+export function suggestExpenseCategory(
+  merchantInput: string,
+  noteInput: string,
+): ExpenseCategory | null {
+  const merchant = merchantInput.trim().toLowerCase();
+  const note = noteInput.trim().toLowerCase();
+  const combined = `${merchant} ${note}`;
+
+  // Neon content rules first (school lunch provider, Club sub-venues, kids'
+  // education, bank penalties, children's clothing).
+  const specific = specificContentSuggestion(merchantInput, noteInput);
+  if (specific) return specific.category;
+
+  // Alcohol wins next: an LCBO run is 酒水 even if the note mentions food.
+  if (includesAny(combined, ALCOHOL_KEYWORDS)) return "酒水";
+
+  // Costco is split by the note: food-court items are Dining, a normal
+  // shop is Groceries.
+  if (combined.includes("costco")) {
+    return includesAny(note, DINING_NOTE_STRONG) ? "Dining" : "Groceries";
+  }
+
+  // A known merchant decides before generic note words, so a Freshway
+  // receipt noted "买菜做午餐" stays Groceries.
+  if (includesAny(merchant, DINING_MERCHANT_KEYWORDS)) return "Dining";
+  if (includesAny(merchant, GROCERY_MERCHANT_KEYWORDS)) return "Groceries";
+
+  if (includesAny(note, DINING_NOTE_STRONG)) return "Dining";
+  if (includesAny(note, GROCERY_NOTE_KEYWORDS)) return "Groceries";
+  if (includesAny(note, DINING_NOTE_GENERIC)) return "Dining";
+  return null;
+}
+
+export const ACCOUNT_KINDS = [
+  "cash",
+  "investment",
+  "credit_card",
+  "liability",
+] as const;
+export type AccountKind = (typeof ACCOUNT_KINDS)[number];
+
+/** Kinds that add to net worth; credit_card and liability subtract. */
+export function isAssetKind(kind: AccountKind): boolean {
+  return kind === "cash" || kind === "investment";
+}
+
+// ---------- dynamic taxonomy seed ----------
+//
+// The taxonomy now lives in the database (categories / subcategories
+// tables) so it can grow; these constants are only the seed for the 15
+// base categories and the fallback if the tables are ever empty.
+// Display names are pure Chinese and match the client's
+// categoryLabel output; canonical keys stay English in the data.
+
+export const CATEGORY_SEED: Record<
+  string,
+  { displayName: string; icon: string; color: string }
+> = {
+  Housing: { displayName: "居住", icon: "home", color: "#5856D6" },
+  Groceries: { displayName: "买菜", icon: "cart", color: "#34C759" },
+  Dining: { displayName: "餐饮", icon: "utensils", color: "#FF9500" },
+  "酒水": { displayName: "酒水", icon: "wine", color: "#AF52DE" },
+  Transport: { displayName: "交通", icon: "car", color: "#007AFF" },
+  "Utilities & Subs": {
+    displayName: "账单与订阅",
+    icon: "zap",
+    color: "#FFCC00",
+  },
+  Shopping: { displayName: "购物", icon: "bag", color: "#FF2D55" },
+  Health: { displayName: "医疗", icon: "pill", color: "#FF3B30" },
+  Travel: { displayName: "旅行", icon: "plane", color: "#30B0C7" },
+  Entertainment: {
+    displayName: "娱乐",
+    icon: "clapper",
+    color: "#A2845E",
+  },
+  "Kids & Education": {
+    displayName: "育儿教育",
+    icon: "graduation",
+    color: "#5E5CE6",
+  },
+  Uncategorized: {
+    displayName: "未分类",
+    icon: "tag",
+    color: "#8E8E93",
+  },
+  Salary: { displayName: "工资", icon: "briefcase", color: "#248A3D" },
+  "Other Income": {
+    displayName: "其他收入",
+    icon: "coins",
+    color: "#30B0C7",
+  },
+  "Internal Transfer": {
+    displayName: "转账",
+    icon: "repeat",
+    color: "#636366",
+  },
+};
+
+/** Display names seeded before the pure-Chinese rename. A database
+ * still carrying one of these exact values gets upgraded to the new
+ * seed display name once; a name the user chose themselves is never
+ * overwritten. Canonical keys and transactions are untouched, and the
+ * English key remains a search alias. */
+export const LEGACY_CATEGORY_DISPLAY_NAMES: Record<string, readonly string[]> = {
+  Housing: ["居住 Housing"],
+  Groceries: ["买菜 Groceries"],
+  Dining: ["餐饮 Dining"],
+  Transport: ["交通 Transport"],
+  "Utilities & Subs": ["Utilities & Subs"],
+  Shopping: ["购物 Shopping"],
+  Health: ["医疗 Health"],
+  Travel: ["旅行 Travel"],
+  Entertainment: ["娱乐 Entertainment"],
+  "Kids & Education": ["Kids & Education"],
+  Uncategorized: ["未分类 Uncategorized"],
+  Salary: ["工资 Salary"],
+  "Other Income": ["其他收入 Other Income"],
+  "Internal Transfer": ["转账 Internal Transfer"],
+};
+
+/** Colors handed to auto-created categories, picked by name hash. */
+export const NEW_CATEGORY_COLORS = [
+  "#FF9500",
+  "#5E5CE6",
+  "#64D2FF",
+  "#BF5AF2",
+  "#FF6482",
+  "#32ADE6",
+  "#66D4CF",
+  "#AC8E68",
+] as const;
+
+// ---------- layered keyword category suggestion ----------
+//
+// Broader merchant/note keyword coverage for categories the original
+// suggestExpenseCategory did not know. Confidence is 'medium': a real
+// signal, but weaker than a merchant rule or the user's own history.
+
+const CATEGORY_KEYWORD_RULES: [readonly string[], string][] = [
+  [
+    ["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "课外班", "兴趣班", "私教", "半私教", "补习", "aquakids", "夏令营", "冬令营", "day camp", "summer camp", "校园餐饮", "meal plan"],
+    "Kids & Education",
+  ],
+  [
+    ["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "toronto hydro", "hydro", "enbridge", "水电", "燃气费", "rogers", "bell", "telus", "fido", "koodo", "internet", "宽带", "手机话费", "netflix", "spotify", "订阅", "subscription", "icloud", "会员费"],
+    "Utilities & Subs",
+  ],
+  [
+    ["停车", "parking", "加油", "油费", "充电", "supercharger", "chargepoint", "ttc", "presto", "地铁", "公交", "uber", "lyft", "出租车", "taxi", "407", "toll"],
+    "Transport",
+  ],
+  [
+    ["药房", "pharmacy", "shoppers drug", "牙科", "dental", "诊所", "clinic", "医院", "hospital", "眼镜", "optical", "健身房", "gym"],
+    "Health",
+  ],
+  [
+    ["机票", "air canada", "westjet", "airline", "酒店", "hotel", "airbnb", "booking.com", "expedia", "旅行", "travel"],
+    "Travel",
+  ],
+  [
+    ["俱乐部会费", "club dues", "membership dues", "活动与社交", "电影", "cinema", "cineplex", "演出", "concert", "门票", "游戏", "game", "steam", "彩票", "lotto", "olg"],
+    "Entertainment",
+  ],
+  [
+    ["房租", "房贷", "rent", "mortgage", "物业费", "condo fee", "地税", "property tax"],
+    "Housing",
+  ],
+  [
+    ["club gear", "儿童服饰", "儿童服装", "孩子衣服", "amazon", "ikea", "宜家", "walmart", "best buy", "apple store", "服装", "衣物", "购物", "shopping"],
+    "Shopping",
+  ],
+  [
+    ["intersections"],
+    "Dining",
+  ],
+];
+
+export type KeywordSuggestion = {
+  category: string;
+  subcategory: string;
+  confidence: "high" | "medium" | "low";
+  basis: string;
+};
+
+/**
+ * Generic keyword layer of the smart suggestion: alcohol / Costco /
+ * known dining & grocery merchants are strong signals; the broader
+ * category keyword table is medium; a bare meal word in the note is a
+ * weak guess and reported as low confidence so the inbox can flag it.
+ */
+export function keywordCategorySuggestion(
+  merchantInput: string,
+  noteInput: string,
+): KeywordSuggestion | null {
+  const merchant = merchantInput.trim().toLowerCase();
+  const note = noteInput.trim().toLowerCase();
+  const combined = `${merchant} ${note}`;
+
+  const specific = specificContentSuggestion(merchantInput, noteInput);
+  if (specific) {
+    return {
+      category: specific.category,
+      subcategory: specific.subcategory,
+      confidence: "high",
+      basis: specific.basis,
+    };
+  }
+
+  const strong = suggestExpenseCategory(merchantInput, noteInput);
+  if (strong !== null) {
+    // The strong layer's weakest branch is a generic meal word in the
+    // note alone; merchant-driven matches are high confidence.
+    const kidsLunch =
+      merchant.includes("kidssential") ||
+      includesAny(note, KIDS_LUNCH_NOTE_KEYWORDS);
+    const merchantDriven =
+      kidsLunch ||
+      includesAny(merchant, ALCOHOL_KEYWORDS) ||
+      merchant.includes("costco") ||
+      includesAny(merchant, DINING_MERCHANT_KEYWORDS) ||
+      includesAny(merchant, GROCERY_MERCHANT_KEYWORDS) ||
+      includesAny(combined, ALCOHOL_KEYWORDS);
+    return {
+      category: strong,
+      subcategory: suggestSubcategory(strong, merchantInput, noteInput),
+      confidence: merchantDriven ? "high" : "low",
+      basis: kidsLunch
+        ? "孩子的 lunch program，分到餐饮 · 孩子午餐"
+        : merchantDriven
+          ? "按商户判断"
+          : "只凭备注里的词猜测，把握不高，确认一下",
+    };
+  }
+  for (const [words, category] of CATEGORY_KEYWORD_RULES) {
+    if (words.some((w) => combined.includes(w))) {
+      return {
+        category,
+        subcategory: suggestSubcategory(category, merchantInput, noteInput),
+        confidence: "medium",
+        basis: "按商户和内容判断",
+      };
+    }
+  }
+  return null;
+}
+
+// ---------- new-category domain signals ----------
+//
+// Life domains the base taxonomy does not cover. When an expense matches
+// a signal but no existing category/subcategory fits, the suggestion
+// engine may PROPOSE creating the category/subcategory — restrained:
+// only when the same signal has appeared at least twice, or the amount
+// is significant, and never when a near-synonym already exists.
+
+export type DomainSignal = {
+  keywords: readonly string[];
+  kind: "category" | "subcategory";
+  /** For kind='category': the proposed category name. For
+   * kind='subcategory': the parent category the new subcategory
+   * belongs under. */
+  category: string;
+  /** The proposed name (category name, or subcategory name). */
+  name: string;
+  /** Default subcategory for a transaction filed under a new category. */
+  defaultSubcategory: string;
+  /** Names that mean "this already exists" — checked against existing
+   * category names, display names, and subcategory names. */
+  synonyms: readonly string[];
+  icon: string;
+  color: string;
+};
+
+export const DOMAIN_SIGNALS: readonly DomainSignal[] = [
+  {
+    keywords: [
+      "宠物", "pet valu", "petsmart", "pet store", "猫粮", "狗粮", "猫砂",
+      "兽医", "veterinary", "pet",
+    ],
+    kind: "category",
+    category: "宠物",
+    name: "宠物",
+    defaultSubcategory: "宠物用品",
+    synonyms: ["宠物", "宠物用品", "猫狗", "猫", "狗", "pet"],
+    icon: "paw",
+    color: "#FF9500",
+  },
+  {
+    // Kids & Education is a base category under the Neon scheme; this
+    // signal remains only so older proposal rows resolve to the same
+    // domain and the engine never proposes a duplicate “教育” category.
+    keywords: [
+      "学费", "托育", "兴趣班", "课外班", "补习", "幼儿园学费", "tuition",
+      "daycare", "childcare", "aquakids", "夏令营", "day camp",
+    ],
+    kind: "category",
+    category: "Kids & Education",
+    name: "Kids & Education",
+    defaultSubcategory: "学费与托育",
+    synonyms: [
+      "kids & education",
+      "kids and education",
+      "孩子教育",
+      "学费与托育",
+      "课外班与私教",
+    ],
+    icon: "graduation",
+    color: "#5E5CE6",
+  },
+  {
+    keywords: ["装修", "建材", "renovation", "翻新", "油漆工", "地板安装"],
+    kind: "subcategory",
+    category: "Housing",
+    name: "装修",
+    defaultSubcategory: "",
+    synonyms: ["装修"],
+    icon: "hammer",
+    color: "#5856D6",
+  },
+];
+
+/** A single unmatched expense at or above this amount is important
+ * enough to justify proposing a new category on first sight. */
+export const NEW_CATEGORY_AMOUNT_THRESHOLD_CENTS = 20000;
+/** Otherwise the same signal must appear at least this many times. */
+export const NEW_CATEGORY_MIN_OCCURRENCES = 2;
diff --git a/packages/core/src/index.ts b/packages/core/src/index.ts
new file mode 100644
index 0000000..69469ed
--- /dev/null
+++ b/packages/core/src/index.ts
@@ -0,0 +1,3 @@
+export * from "./constants";
+export * from "./ledger";
+export { normalizeRefundAmount } from "./refund";
diff --git a/packages/core/src/ledger.ts b/packages/core/src/ledger.ts
new file mode 100644
index 0000000..2e8fd37
--- /dev/null
+++ b/packages/core/src/ledger.ts
@@ -0,0 +1,413 @@
+import { TAX_SUBCATEGORY, type AccountKind, type TxType } from "./constants";
+
+export type LineItem = {
+  name: string;
+  subcategory: string;
+  quantity?: number;
+  unitPriceCents?: number;
+  amountCents: number;
+};
+
+export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
+  cash: "现金",
+  investment: "投资",
+  credit_card: "信用卡",
+  liability: "负债",
+};
+
+/** "$1,234.56" from integer cents; sign shown when negative. */
+export function fmtMoney(cents: number): string {
+  const sign = cents < 0 ? "−" : "";
+  const abs = Math.abs(cents);
+  const dollars = Math.floor(abs / 100);
+  const rest = abs % 100;
+  return `${sign}$${dollars.toLocaleString("en-CA")}.${String(rest).padStart(2, "0")}`;
+}
+
+/** Parse a user-typed dollar string ("133", "59.23") into cents, or null. */
+export function parseDollarsToCents(text: string): number | null {
+  const t = text.trim().replace(/[$,]/g, "");
+  if (!t) return null;
+  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
+  const [whole = "0", frac = ""] = t.split(".");
+  return Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, "0") || "0", 10);
+}
+
+/** Signed variant for refund offsets: "-608", "−608.00" → -60800. */
+export function parseSignedDollarsToCents(text: string): number | null {
+  const t = text.trim().replace(/−/g, "-");
+  if (!t) return null;
+  const negative = t.startsWith("-");
+  const cents = parseDollarsToCents(negative ? t.slice(1) : t);
+  if (cents === null) return null;
+  return negative ? -cents : cents;
+}
+
+export function centsToDollarInput(cents: number): string {
+  return (cents / 100).toFixed(2);
+}
+
+export function currentMonth(): string {
+  const now = new Date();
+  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
+}
+
+export function todayDate(): string {
+  const now = new Date();
+  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
+}
+
+export function shiftMonth(month: string, delta: number): string {
+  const [y = 1970, m = 1] = month.split("-").map(Number);
+  const d = new Date(y, m - 1 + delta, 1);
+  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
+}
+
+export function monthLabel(month: string): string {
+  const [y = "", m = ""] = month.split("-");
+  return `${y} 年 ${Number.parseInt(m, 10)} 月`;
+}
+
+/** Days elapsed in the month counting today when it is the current month. */
+export function daysElapsed(month: string): number {
+  const now = new Date();
+  const [y = 1970, m = 1] = month.split("-").map(Number);
+  const daysIn = new Date(y, m, 0).getDate();
+  if (now.getFullYear() === y && now.getMonth() + 1 === m) return now.getDate();
+  if (new Date(y, m - 1, 1) > now) return 0;
+  return daysIn;
+}
+
+export function daysInMonth(month: string): number {
+  const [y = 1970, m = 1] = month.split("-").map(Number);
+  return new Date(y, m, 0).getDate();
+}
+
+export function weekdayOf(dateStr: string): number {
+  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
+  return new Date(y, m - 1, d).getDay();
+}
+
+export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];
+
+// ---------- category display metadata (redesign spec §2) ----------
+//
+// The taxonomy itself is unchanged (the lists above are the source of
+// truth); this only adds the Chinese display name, icon-tile color, and
+// lucide icon name used by the new UI.
+
+export type CategoryMeta = { zh: string; color: string; icon: string };
+
+export const CATEGORY_META: Record<string, CategoryMeta> = {
+  // Neon palette (P1-8): one iOS system-color set shared by icons,
+  // bars and the heatmap. Icon tiles use the color at 18% opacity.
+  Housing: { zh: "居住", color: "#0A84FF", icon: "home" },
+  Groceries: { zh: "买菜", color: "#34C759", icon: "cart" },
+  Dining: { zh: "餐饮", color: "#FF9F0A", icon: "utensils" },
+  "酒水": { zh: "酒水", color: "#AC8E68", icon: "wine" },
+  Transport: { zh: "交通", color: "#64D2FF", icon: "car" },
+  "Utilities & Subs": { zh: "账单与订阅", color: "#5AC8FA", icon: "zap" },
+  Shopping: { zh: "购物", color: "#BF5AF2", icon: "bag" },
+  Health: { zh: "医疗", color: "#FF6961", icon: "pill" },
+  Travel: { zh: "旅行", color: "#00C7BE", icon: "plane" },
+  Entertainment: { zh: "娱乐", color: "#FF375F", icon: "clapper" },
+  "Kids & Education": {
+    zh: "育儿教育",
+    color: "#5E5CE6",
+    icon: "graduation",
+  },
+  "人情往来": { zh: "人情往来", color: "#FFD60A", icon: "gift" },
+  "生意支出": { zh: "生意支出", color: "#0A84FF", icon: "briefcase" },
+  "其他": { zh: "其他", color: "#8E8E93", icon: "tag" },
+  Uncategorized: { zh: "未分类", color: "#8E8E93", icon: "tag" },
+  Salary: { zh: "工资", color: "#30D158", icon: "briefcase" },
+  "Other Income": { zh: "其他收入", color: "#FFD60A", icon: "coins" },
+  "Internal Transfer": { zh: "转账", color: "#8E8E93", icon: "repeat" },
+};
+
+export function categoryMeta(category: string): CategoryMeta {
+  return (
+    CATEGORY_META[category] ?? { zh: "", color: "#8E8E93", icon: "tag" }
+  );
+}
+
+/** Pure-Chinese display name (买菜 / 账单与订阅 / 育儿教育 …). The
+ * canonical English key stays in the data and remains a search alias
+ * server-side; it never shows in the UI. User-created categories show
+ * their own name as-is. */
+export function categoryLabel(category: string): string {
+  const meta = categoryMeta(category);
+  if (meta.zh) return meta.zh;
+  return category;
+}
+
+/** "2026-12" → "2026年12月" */
+export function monthTitle(month: string): string {
+  const [y = "", m = ""] = month.split("-");
+  return `${y}年${Number.parseInt(m, 10)}月`;
+}
+
+/** "2026-12" → "12月" */
+export function monthShort(month: string): string {
+  const [, m = ""] = month.split("-");
+  return `${Number.parseInt(m, 10)}月`;
+}
+
+/** Days left in the month NOT counting today (spec §5.7 denominator).
+ * Past months: 0. Future months: the whole month. */
+export function daysRemainingExcludingToday(month: string): number {
+  const now = new Date();
+  const [y = 1970, m = 1] = month.split("-").map(Number);
+  const total = new Date(y, m, 0).getDate();
+  if (now.getFullYear() === y && now.getMonth() + 1 === m) {
+    return total - now.getDate();
+  }
+  if (new Date(y, m - 1, 1) > now) return total;
+  return 0;
+}
+
+/** Categories whose cap is a fixed bill paid in one go (rent/mortgage,
+ * utilities & subscriptions, kids' tuition & lessons). Reaching the
+ * cap there means "paid", not "about to overspend", so the bar never
+ * turns orange for them — only a real overspend is red. */
+export const FIXED_BUDGET_CATEGORIES: ReadonlySet<string> = new Set([
+  "Housing",
+  "Utilities & Subs",
+  "Kids & Education",
+]);
+
+export function isFixedBudgetCategory(category: string): boolean {
+  return FIXED_BUDGET_CATEGORIES.has(category);
+}
+
+/** True when a fixed category has essentially reached its cap without
+ * exceeding it — the bill is paid off for the month. */
+export function isBudgetPaidOff(
+  category: string,
+  spentCents: number,
+  limitCents: number,
+): boolean {
+  return (
+    isFixedBudgetCategory(category) &&
+    limitCents > 0 &&
+    spentCents <= limitCents &&
+    spentCents >= limitCents * 0.99
+  );
+}
+
+/** Budget health color: <75% green, 75–100% orange, >100% red — except
+ * fixed-bill categories (see above), which go neutral grey as they
+ * approach the cap and green once paid off; only overspend is red.
+ * Shared by the budget page, overview bars, drill-down and the ring. */
+export function budgetBarColor(
+  spentCents: number,
+  limitCents: number,
+  category?: string,
+): string {
+  if (limitCents <= 0) return "var(--positive)";
+  const ratio = spentCents / limitCents;
+  if (ratio > 1) return "var(--expense)";
+  if (category && isFixedBudgetCategory(category)) {
+    if (ratio >= 0.99) return "var(--positive)";
+    if (ratio >= 0.75) return "var(--tertiary)";
+    return "var(--positive)";
+  }
+  if (ratio >= 0.75) return "var(--warn)";
+  return "var(--positive)";
+}
+
+/** True only for the calendar month containing today — time-progress
+ * ticks/dots render only then (a past month has no "today" on it). */
+export function isCurrentMonth(month: string): boolean {
+  return month === currentMonth();
+}
+
+/** Fraction of the month already elapsed (today included), 0–1 —
+ * the white time-progress tick on budget bars and the ring dot. */
+export function monthTimeProgress(month: string): number {
+  const total = daysInMonth(month);
+  if (total <= 0) return 0;
+  return Math.max(0, Math.min(1, daysElapsed(month) / total));
+}
+
+type SplitTx = {
+  subcategory: string;
+  lineItems: readonly { subcategory: string }[];
+};
+
+/** How a transaction's subcategory reads in list subtitles:
+ * several distinct line-item subcategories → "" (the list shows the
+ * category alone; the split itself is visible in the grouped detail);
+ * one → that subcategory; none → the row subcategory or "". */
+export function splitLabel(tx: SplitTx): string {
+  const distinct = [
+    ...new Set(
+      tx.lineItems.map((i) => i.subcategory).filter((s) => s !== ""),
+    ),
+  ];
+  if (distinct.length >= 2) return "";
+  if (distinct.length === 1) {
+    const only = distinct[0] ?? "";
+    if (only !== TAX_SUBCATEGORY) return only;
+    return tx.subcategory || only;
+  }
+  return tx.subcategory;
+}
+
+export type LineItemGroup = {
+  subcategory: string;
+  items: LineItem[];
+  subtotal: number;
+};
+
+/** Line items grouped by subcategory in first-appearance order (the
+ * 税费 items form their own group like any other), each group carrying
+ * its subtotal — the shape the transaction detail renders: a group
+ * subtitle, then the things bought under it. Items without a
+ * subcategory group under 待细分. */
+export function groupLineItems(items: readonly LineItem[]): LineItemGroup[] {
+  const order: string[] = [];
+  const map = new Map<string, LineItem[]>();
+  for (const item of items) {
+    const key = item.subcategory || "待细分";
+    if (!map.has(key)) {
+      map.set(key, []);
+      order.push(key);
+    }
+    map.get(key)?.push(item);
+  }
+  return order.map((subcategory) => {
+    const groupItems = map.get(subcategory) ?? [];
+    return {
+      subcategory,
+      items: groupItems,
+      subtotal: groupItems.reduce((s, i) => s + i.amountCents, 0),
+    };
+  });
+}
+
+/** "× 2 · 单价 $3.50" style meta for one line item; "" when the receipt
+ * recorded neither a quantity nor a unit price. */
+export function lineItemMeta(item: LineItem): string {
+  const parts: string[] = [];
+  if (item.quantity !== undefined) parts.push(`× ${item.quantity}`);
+  if (item.unitPriceCents !== undefined)
+    parts.push(`单价 ${fmtMoney(item.unitPriceCents)}`);
+  return parts.join(" · ");
+}
+
+/** "12月11日 周五" style group heading for a YYYY-MM-DD date. */
+export function dayHeading(dateStr: string): string {
+  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
+  const wd = WEEKDAY_LABELS[new Date(y, m - 1, d).getDay()] ?? "";
+  return `${m}月${d}日 周${wd}`;
+}
+
+export function isToday(dateStr: string): boolean {
+  return dateStr === todayDate();
+}
+
+// ---------- refund offset pairs ----------
+//
+// A refund is a negative expense in the same category/subcategory as
+// the original purchase, never income. When the two legs are both in
+// view they form a pair the UI can fold/grey as
+// 「已全额退款 · 净额 $0」 while keeping both original rows reachable.
+
+export type RefundPairTx = {
+  id: number;
+  type: string;
+  amountCents: number;
+  merchant: string;
+  category: string;
+  subcategory: string;
+  date: string;
+  note: string;
+};
+
+export type RefundPair<T extends RefundPairTx> = {
+  key: string;
+  positive: T;
+  negative: T;
+};
+
+function dateDistanceDays(a: string, b: string): number {
+  const [ay = 1970, am = 1, ad = 1] = a.split("-").map(Number);
+  const [by = 1970, bm = 1, bd = 1] = b.split("-").map(Number);
+  return Math.abs(
+    Math.round(
+      (Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000,
+    ),
+  );
+}
+
+export function findRefundPairs<T extends RefundPairTx>(
+  items: readonly T[],
+): { pairs: RefundPair<T>[]; pairedIds: Set<number> } {
+  const positives = items.filter(
+    (t) => t.type === "expense" && t.amountCents > 0,
+  );
+  const negatives = items.filter(
+    (t) => t.type === "expense" && t.amountCents < 0,
+  );
+  const usedPositiveIds = new Set<number>();
+  const pairs: RefundPair<T>[] = [];
+
+  for (const negative of negatives) {
+    const refundSignal = /退款|冲销|refund|reversal|credit memo/i.test(
+      negative.note,
+    );
+    const candidates = positives
+      .filter((positive) => {
+        if (usedPositiveIds.has(positive.id)) return false;
+        if (positive.amountCents !== -negative.amountCents) return false;
+        if (
+          positive.merchant.trim().toLowerCase() !==
+          negative.merchant.trim().toLowerCase()
+        ) {
+          return false;
+        }
+        if (positive.category !== negative.category) return false;
+        if (positive.subcategory !== negative.subcategory) return false;
+        if (dateDistanceDays(positive.date, negative.date) > 62) return false;
+        if (refundSignal) return true;
+        // Without an explicit refund word, require a shared distinctive
+        // latin token (e.g. Aquakids) so equal amounts do not fold by
+        // coincidence.
+        const tokens = (text: string) =>
+          new Set(
+            text
+              .toLowerCase()
+              .split(/[^a-z0-9]+/)
+              .filter(
+                (w) =>
+                  w.length >= 4 &&
+                  !["club", "club", "member", "charge"].includes(w),
+              ),
+          );
+        const positiveTokens = tokens(`${positive.merchant} ${positive.note}`);
+        const negativeTokens = tokens(`${negative.merchant} ${negative.note}`);
+        return [...negativeTokens].some((w) => positiveTokens.has(w));
+      })
+      .sort(
+        (a, b) =>
+          dateDistanceDays(a.date, negative.date) -
+          dateDistanceDays(b.date, negative.date),
+      );
+    const positive = candidates[0];
+    if (!positive) continue;
+    usedPositiveIds.add(positive.id);
+    pairs.push({
+      key: `refund-${positive.id}-${negative.id}`,
+      positive,
+      negative,
+    });
+  }
+
+  const pairedIds = new Set<number>();
+  for (const pair of pairs) {
+    pairedIds.add(pair.positive.id);
+    pairedIds.add(pair.negative.id);
+  }
+  return { pairs, pairedIds };
+}
diff --git a/packages/core/src/refund.ts b/packages/core/src/refund.ts
new file mode 100644
index 0000000..5c015b6
--- /dev/null
+++ b/packages/core/src/refund.ts
@@ -0,0 +1,38 @@
+import type { TxType } from "./constants";
+import type { LineItem } from "./ledger";
+
+export function normalizeRefundAmount(args: {
+  type: TxType;
+  amountCents: number;
+  lineItems: LineItem[];
+  isRefund?: boolean;
+  refund?: boolean;
+}): { amountCents: number; lineItems: LineItem[] } {
+  const refundFlag = args.isRefund === true || args.refund === true;
+  if (args.amountCents === 0) {
+    throw new Error("Amount must not be zero");
+  }
+  if (refundFlag && args.type !== "expense") {
+    throw new Error("A refund offset must be an expense, not income or a transfer");
+  }
+  if (args.amountCents < 0 && args.type !== "expense") {
+    throw new Error("Only an expense can be negative (a refund offset)");
+  }
+  if (args.type !== "expense" || (!refundFlag && args.amountCents > 0)) {
+    return { amountCents: args.amountCents, lineItems: args.lineItems };
+  }
+  const amountCents = -Math.abs(args.amountCents);
+  const itemsSum = args.lineItems.reduce((s, i) => s + i.amountCents, 0);
+  let lineItems = args.lineItems;
+  if (
+    lineItems.length > 0 &&
+    (itemsSum === Math.abs(amountCents) ||
+      (refundFlag && lineItems.every((i) => i.amountCents >= 0)))
+  ) {
+    lineItems = lineItems.map((i) => ({
+      ...i,
+      amountCents: -Math.abs(i.amountCents),
+    }));
+  }
+  return { amountCents, lineItems };
+}
diff --git a/packages/core/tests/core.test.ts b/packages/core/tests/core.test.ts
new file mode 100644
index 0000000..687a69d
--- /dev/null
+++ b/packages/core/tests/core.test.ts
@@ -0,0 +1,111 @@
+import { expect, test } from "bun:test";
+import * as core from "../src";
+
+test("matches the Muse constants mirror with LF line endings", async () => {
+  const canonical = Bun.file(new URL("../src/constants.ts", import.meta.url));
+  const mirror = Bun.file(new URL("../../../server/src/constants.ts", import.meta.url));
+
+  expect((await canonical.text()).replaceAll("\r\n", "\n")).toBe(
+    (await mirror.text()).replaceAll("\r\n", "\n"),
+  );
+});
+
+test("copies the Muse refund normalizer exactly apart from export and CRLF", async () => {
+  const actions = Bun.file(new URL("../../../server/src/actions.ts", import.meta.url));
+  const refund = Bun.file(new URL("../src/refund.ts", import.meta.url));
+  const declaration = /^(?:export )?function normalizeRefundAmount\([\s\S]*?^}$/m;
+  const original = (await actions.text()).replaceAll("\r\n", "\n").match(declaration)?.[0];
+  const copied = (await refund.text()).replaceAll("\r\n", "\n").match(declaration)?.[0];
+
+  expect(original).toBeDefined();
+  expect(copied?.replace(/^export /, "")).toBe(original);
+});
+
+const item = { name: "Tea", subcategory: "咖啡奶茶", amountCents: 500, quantity: 2, unitPriceCents: 250 };
+const tax = { name: "Tax", subcategory: "税费", amountCents: 65 };
+const discount = { name: "Discount", subcategory: "", amountCents: -55 };
+
+test.each(["expense", "income", "transfer"] as const)(
+  "keeps a positive %s and its line items with both flags false",
+  (type) => {
+    const lineItems = [item, tax];
+    const result = core.normalizeRefundAmount({ type, amountCents: 565, lineItems, isRefund: false, refund: false });
+
+    expect(result.amountCents).toBe(565);
+    expect(result.lineItems).toBe(lineItems);
+  },
+);
+
+test.each([{ isRefund: true, refund: false }, { isRefund: false, refund: true }])(
+  "recognizes either refund flag (%p) even when the other is false",
+  (flags) => {
+    const lineItems = [item, tax];
+    const result = core.normalizeRefundAmount({ type: "expense", amountCents: 565, lineItems, ...flags });
+
+    expect(result).toEqual({
+      amountCents: -565,
+      lineItems: [{ ...item, amountCents: -500 }, { ...tax, amountCents: -65 }],
+    });
+    expect(lineItems.map((line) => line.amountCents)).toEqual([500, 65]);
+  },
+);
+
+test("uses positive line magnitudes that sum to an unflagged negative expense", () => {
+  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -565, lineItems: [item, tax] });
+
+  expect(result.amountCents).toBe(-565);
+  expect(result.lineItems.map((line) => line.amountCents)).toEqual([-500, -65]);
+});
+
+test("preserves already signed refund lines, including a mixed-sign receipt", () => {
+  const lineItems = [{ ...item, amountCents: -500 }, tax];
+  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -435, lineItems, refund: true });
+
+  expect(result.amountCents).toBe(-435);
+  expect(result.lineItems).toBe(lineItems);
+});
+
+test("uses absolute line magnitudes when mixed signs sum to the refund magnitude", () => {
+  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -445, lineItems: [item, discount] });
+
+  expect(result.lineItems.map((line) => line.amountCents)).toEqual([-500, -55]);
+});
+
+test("uses nonnegative line magnitudes for a flagged refund even when the sum differs", () => {
+  const lineItems = [item, { ...tax, amountCents: 0 }];
+  const result = core.normalizeRefundAmount({ type: "expense", amountCents: 565, lineItems, isRefund: true });
+
+  expect(result.amountCents).toBe(-565);
+  expect(result.lineItems.map((line) => line.amountCents)).toEqual([-500, -0]);
+});
+
+test("keeps unmatched positive lines for an unflagged negative expense", () => {
+  const lineItems = [item];
+  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -565, lineItems });
+
+  expect(result.amountCents).toBe(-565);
+  expect(result.lineItems).toBe(lineItems);
+});
+
+test("normalizes a flagged expense with no line items", () => {
+  const lineItems: core.LineItem[] = [];
+  const result = core.normalizeRefundAmount({ type: "expense", amountCents: 565, lineItems, refund: true });
+
+  expect(result.amountCents).toBe(-565);
+  expect(result.lineItems).toBe(lineItems);
+});
+
+test.each([0, -0])("rejects a zero amount (%p) before checking the refund type", (amountCents) => {
+  expect(() => core.normalizeRefundAmount({ type: "income", amountCents, lineItems: [], isRefund: true }))
+    .toThrow("Amount must not be zero");
+});
+
+test.each(["income", "transfer"] as const)("rejects a flagged positive %s", (type) => {
+  expect(() => core.normalizeRefundAmount({ type, amountCents: 565, lineItems: [], refund: true }))
+    .toThrow("A refund offset must be an expense, not income or a transfer");
+});
+
+test.each(["income", "transfer"] as const)("rejects an unflagged negative %s", (type) => {
+  expect(() => core.normalizeRefundAmount({ type, amountCents: -565, lineItems: [] }))
+    .toThrow("Only an expense can be negative (a refund offset)");
+});
diff --git a/packages/core/tsconfig.json b/packages/core/tsconfig.json
new file mode 100644
index 0000000..6a58fd6
--- /dev/null
+++ b/packages/core/tsconfig.json
@@ -0,0 +1,14 @@
+{
+  "compilerOptions": {
+    "target": "ES2022",
+    "module": "Preserve",
+    "moduleResolution": "bundler",
+    "types": ["bun"],
+    "strict": true,
+    "noUncheckedIndexedAccess": true,
+    "verbatimModuleSyntax": true,
+    "skipLibCheck": true,
+    "noEmit": true
+  },
+  "include": ["src/**/*.ts", "tests/**/*.ts"]
+}
diff --git a/scripts/sync-core.ts b/scripts/sync-core.ts
new file mode 100644
index 0000000..71c1d28
--- /dev/null
+++ b/scripts/sync-core.ts
@@ -0,0 +1,20 @@
+// Run manually with Bun to refresh the Muse server constants mirror.
+const canonical = Bun.file(new URL("../packages/core/src/constants.ts", import.meta.url));
+const mirror = new URL("../server/src/constants.ts", import.meta.url);
+const args = Bun.argv.slice(2);
+
+if (args.length === 0) {
+  await Bun.write(mirror, canonical);
+  console.log("Updated server/src/constants.ts from packages/core/src/constants.ts.");
+} else if (args.length === 1 && args[0] === "--check") {
+  const [source, target] = await Promise.all([canonical.text(), Bun.file(mirror).text()]);
+  if (source.replaceAll("\r\n", "\n") === target.replaceAll("\r\n", "\n")) {
+    console.log("Muse server constants mirror matches packages/core/src/constants.ts.");
+  } else {
+    console.error("Muse server constants mirror differs. Run bun scripts/sync-core.ts to sync it.");
+    process.exitCode = 1;
+  }
+} else {
+  console.error("Usage: bun scripts/sync-core.ts [--check]");
+  process.exitCode = 1;
+}
(Read the files above for context if needed; do not search the whole repository.)

## Checkpoints
1. Any introduced behavior difference or public type regression? 2. Refund source parity and mirror guard, file paths and argument handling. 3. No external dependency or protected write during tests. Only material introduced issues. Do not speculate about missing native or Muse deployment evidence.

## Reply (English, ≤ 150 words), EXACTLY this format (pasted into .agents/REVIEWS.md)

## p0-core - review 1 - gemini:neon (gemini-4-neon-high/high) - <date>
VERDICT: PASS | FAIL | BLOCKED
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
Categories: <comma list from boundary, test, compat, infra, spec>

PASS = no critical/major defect (minor-only may PASS with notes). Real defects only, no style nits. BLOCKED = missing evidence or an external dependency; say what is missing.
