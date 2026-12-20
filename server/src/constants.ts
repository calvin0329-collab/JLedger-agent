// Shared ledger constants: the base category taxonomy and account kinds.
// The category list is user-mandated — do not add synonyms or extra buckets.
// design-review scheme (approved 2026-12-13): kids' education is its own expense
// category; club spending is classified by what was bought (lessons, dues,
// dining, clothing), with the merchant dimension carrying the club total.
// 酒水 stays a top-level category and the school lunch program stays Dining · 孩子午餐.
// Dining subcategories are meals, not dish kinds (owner, 2026-12-20):
// 早餐 / 早茶 / 午餐 / 晚餐 / 夜宵 / 下午茶, plus the two retained
// non-meal buckets 咖啡奶茶 and 孩子午餐. The old kind buckets
// (正餐 / 快餐 / 小吃甜点 / 外卖) are abolished for new entries;
// historical rows still carrying them keep displaying under their
// stored value until the owner reassigns them. Sweets bought as goods are Shopping · 甜品, not Dining.

export const EXPENSE_CATEGORIES = [
  "Housing",
  "Groceries",
  "Dining",
  "酒水",
  "Transport",
  "Utilities & Subs",
  "Shopping",
  "Health",
  "Travel",
  "Entertainment",
  "Kids & Education",
  "Uncategorized",
] as const;

export const INCOME_CATEGORIES = ["Salary", "Other Income"] as const;

export const TRANSFER_CATEGORY = "Internal Transfer";

export const ALL_CATEGORIES = [
  ...EXPENSE_CATEGORIES,
  ...INCOME_CATEGORIES,
  TRANSFER_CATEGORY,
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export type Category = (typeof ALL_CATEGORIES)[number];

export const TX_TYPES = ["expense", "income", "transfer"] as const;
export type TxType = (typeof TX_TYPES)[number];

export function categoriesForType(type: TxType): readonly string[] {
  if (type === "expense") return EXPENSE_CATEGORIES;
  if (type === "income") return INCOME_CATEGORIES;
  return [TRANSFER_CATEGORY];
}

// ---------- subcategory taxonomy (layer 2) ----------
//
// Fixed subcategory list per category. Empty string means "not yet
// subcategorized" and is always allowed. A transaction whose line items
// span several subcategories keeps subcategory="" at the row level; the
// per-subcategory totals are then computed from its line items.

export const SUBCATEGORIES: Record<string, readonly string[]> = {
  Housing: ["房租/房贷", "物业/地税", "维修", "家具家电"],
  Groceries: [
    "肉类",
    "蔬菜水果",
    "主食粮油",
    "调料干货",
    "零食饮料",
    "熟食",
    "乳制品",
    "冷冻食品",
    "其他食材",
  ],
  Dining: ["早餐", "早茶", "午餐", "晚餐", "夜宵", "下午茶", "咖啡奶茶", "孩子午餐"],
  "酒水": ["啤酒", "葡萄酒", "烈酒", "其他酒水"],
  Transport: ["油费/充电", "停车", "公共交通", "维修保养", "罚单", "保险/牌照"],
  "Utilities & Subs": ["水电燃气", "网络/手机", "订阅服务", "其他账单", "银行手续费与罚金"],
  Shopping: ["衣物", "家居日用", "电子产品", "孩子用品", "运动户外", "个护美容", "其他购物", "儿童服饰", "甜品"],
  Health: ["药品", "门诊/牙科", "保险", "健身"],
  Travel: ["机票", "住宿", "交通", "餐饮", "门票活动"],
  Entertainment: ["电影/演出", "游戏", "书影音", "其他娱乐", "俱乐部会费", "活动与社交"],
  "Kids & Education": ["学费与托育", "课外班与私教", "营地项目", "校园餐饮与杂费"],
  Uncategorized: [],
  Salary: ["工资", "奖金"],
  "Other Income": ["退款", "利息", "其他"],
  "Internal Transfer": [],
};

/** Extra subcategory allowed on line items only (receipt tax line).
 * Dining is the exception: a meal receipt's HST/tip lines carry the
 * meal subcategory like every other line, so the whole receipt lands
 * in one meal bucket; the receipt detail still separates HST/tip by
 * line name. Other categories keep the 税费 line bucket. */
export const TAX_SUBCATEGORY = "税费";

/** Abolished Dining kind buckets. Never offered or suggested for new
 * entries; historical rows carrying one keep it (and keep bucketing
 * under it) until the user assigns a meal. */
export const LEGACY_DINING_SUBCATEGORIES = [
  "正餐",
  "快餐",
  "小吃甜点",
  "外卖",
] as const;

export function isLegacyDiningSubcategory(
  category: string,
  subcategory: string,
): boolean {
  return (
    category === "Dining" &&
    (LEGACY_DINING_SUBCATEGORIES as readonly string[]).includes(subcategory)
  );
}

export function subcategoriesForCategory(category: string): readonly string[] {
  return SUBCATEGORIES[category] ?? [];
}

export function isValidSubcategory(category: string, subcategory: string): boolean {
  if (subcategory === "") return true;
  return subcategoriesForCategory(category).includes(subcategory);
}

export function isValidLineItemSubcategory(
  category: string,
  subcategory: string,
): boolean {
  if (subcategory === TAX_SUBCATEGORY) return true;
  // Historical Dining rows may still carry an abolished kind bucket
  // on their lines; that stored value stays valid to keep, it is
  // just never offered or suggested again.
  if (isLegacyDiningSubcategory(category, subcategory)) return true;
  return isValidSubcategory(category, subcategory);
}

// ---------- subcategory suggestion ----------
//
// Keyword rules over a line-item name (receipt line) or a whole
// transaction's merchant+note. Used only as a default; an explicitly
// chosen subcategory is never overridden. No confident match = "".

const GROCERY_ITEM_RULES: [readonly string[], string][] = [
  [["凉皮", "熟食", "烤鸭", "烧腊", "卤味", "sesame paste noodle", "noodle special"], "熟食"],
  [["大米", "面包", "面条", "面粉", "馒头", "rice", "bread", "brioche", "flour", "pasta", "面包酱", "toast spread"], "主食粮油"],
  [["排骨", "猪筒骨", "猪肉", "牛肉", "鸡肉", "羊肉", "鱼", "虾", "海鲜", "肉", "pork", "beef", "chicken", "lamb", "salmon", "spare rib", "leg bone"], "肉类"],
  [["豆芽", "秋葵", "西葫芦", "莲藕", "蔬菜", "水果", "苹果", "香蕉", "橙", "瓜", "菜", "葱", "姜", "蒜", "beansprout", "bean sprout", "okra", "zucchini", "lotus root", "vegetable", "fruit"], "蔬菜水果"],
  [["八角", "调料", "酱油", "醋", "盐", "糖", "香料", "star anise", "spice", "soy sauce"], "调料干货"],
  [["牛奶", "酸奶", "奶酪", "芝士", "黄油", "鸡蛋", "milk", "yogurt", "cheese", "butter", "egg"], "乳制品"],
  [["冷冻", "速冻", "frozen", "冰淇淋", "ice cream"], "冷冻食品"],
  [["零食", "薯片", "饼干", "糖果", "巧克力", "饮料", "可乐", "果汁", "snack", "chips", "cookie", "candy", "chocolate", "juice", "soda"], "零食饮料"],
];

// Dining classifies by meal, never by dish kind: a burger at noon is
// 午餐, dim sum at 11:09 with 早茶 in the note is 早茶. Explicit meal
// words in the note/merchant win first; then a coffee/drink purchase
// stays 咖啡奶茶; then the transaction time decides （约11点前早餐、
// 11–15午餐、17–21晚餐、21后夜宵；15–17 留空待确认）. 早茶 and 下午茶
// are never guessed from the clock — they need the word (or a dim-sum
// merchant context) in the text. No signal = "" (待确认）, never a
// fallback to what the food was.
const DINING_MEAL_WORD_RULES: [readonly string[], string][] = [
  [["早茶", "饮茶", "dim sum", "yum cha", "茶楼"], "早茶"],
  [["下午茶", "afternoon tea", "high tea"], "下午茶"],
  [["夜宵", "宵夜", "late-night snack", "late night snack"], "夜宵"],
  [["早餐", "早饭", "breakfast"], "早餐"],
  [["午餐", "午饭", "lunch"], "午餐"],
  [["晚餐", "晚饭", "dinner", "supper"], "晚餐"],
];

const DINING_COFFEE_WORDS = [
  "咖啡",
  "奶茶",
  "coffee",
  "latte",
  "cappuccino",
  "espresso",
  "bubble tea",
  "茶饮",
  "果汁",
  "juice",
] as const;

/** Meal subcategory for a Dining transaction from merchant + note +
 * optional local time ("HH:MM"). "" when no meal can be told. */
export function suggestDiningSubcategory(
  merchantInput: string,
  noteInput: string,
  time?: string | null,
): string {
  const merchant = merchantInput.trim().toLowerCase();
  const combined = `${merchant} ${noteInput.trim().toLowerCase()}`;
  if (
    combined.includes("lunch program") ||
    combined.includes("学校午餐") ||
    combined.includes("孩子午餐")
  ) {
    return "孩子午餐";
  }
  for (const [words, sub] of DINING_MEAL_WORD_RULES) {
    if (words.some((w) => combined.includes(w))) return sub;
  }
  if (DINING_COFFEE_WORDS.some((w) => combined.includes(w))) {
    return "咖啡奶茶";
  }
  if (merchant.includes("starbucks") || merchant.includes("星巴克")) {
    return "咖啡奶茶";
  }
  const hour = time ? Number.parseInt(time.slice(0, 2), 10) : Number.NaN;
  if (Number.isFinite(hour)) {
    if (hour >= 21 || hour < 5) return "夜宵";
    if (hour < 11) return "早餐";
    if (hour < 15) return "午餐";
    if (hour >= 17) return "晚餐";
    return "";
  }
  // A Tim Hortons run with no meal word and no time is a coffee run;
  // with a time, the clock above already called the meal.
  if (merchant.includes("tim hortons")) return "咖啡奶茶";
  return "";
}

const SHOPPING_ITEM_RULES: [readonly string[], string][] = [
  // Sweets bought as goods are
  // Shopping · 甜品, not a meal.
  [["甜品", "马卡龙", "macaron", "dessert shop", "蛋糕", "cake"], "甜品"],
  // Children's clothing has its own subcategory (design-review scheme); it wins
  // over the generic kids-goods and sports rules below.
  [["儿童服饰", "儿童服装", "孩子衣服", "孩子鞋", "儿童鞋", "kids sweatpant", "kids sweater", "kids clothing", "children's clothing", "childrens clothing", "kids shoes", "children shoes"], "儿童服饰"],
  [["滑雪", "ski", "snowboard", "雪板", "雪镜", "头盔"], "运动户外"],
  [["耳机", "手机", "电脑", "平板", "充电器", "headphone", "phone", "laptop", "tablet", "charger"], "电子产品"],
  [["宝宝", "儿童", "婴儿", "kids", "baby", "尿布", "奶粉"], "孩子用品"],
];

const KIDS_EDUCATION_ITEM_RULES: [readonly string[], string][] = [
  [["营地", "夏令营", "冬令营", "春令营", "day camp", "summer camp", "march break camp", "camp program"], "营地项目"],
  [["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "preschool", "nursery school"], "学费与托育"],
  [["校园餐饮", "校内餐饮", "学校餐费", "meal plan", "campus dining", "school fees", "校园杂费"], "校园餐饮与杂费"],
  [["课外班", "兴趣班", "私教", "半私教", "补习", "swim school", "滑冰", "合唱", "游泳", "钢琴", "舞蹈", "足球课", "篮球课", "网球课", "skating", "learn to skate", "kids skating", "choir", "swim", "lesson", "tutoring", "private lesson", "semi-private"], "课外班与私教"],
];

const ENTERTAINMENT_ITEM_RULES: [readonly string[], string][] = [
  [["俱乐部会费", "会费", "dues", "membership dues", "club dues"], "俱乐部会费"],
  [["活动与社交", "winter event", "outdoor skate", "social event", "club event", "俱乐部活动", "社交活动"], "活动与社交"],
  [["电影", "演出", "movie", "cinema", "concert"], "电影/演出"],
  [["彩票", "lotto", "olg", "游戏", "game"], "游戏"],
  [["书", "音乐", "book", "music"], "书影音"],
];

const UTILITIES_ITEM_RULES: [readonly string[], string][] = [
  [["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "dishonoured", "dishonored"], "银行手续费与罚金"],
  [["订阅", "subscription", "月费", "会员"], "订阅服务"],
  [["水电", "燃气", "hydro", "electric", "gas bill", "water bill"], "水电燃气"],
  [["网络", "手机", "宽带", "internet", "mobile", "rogers", "bell", "telus"], "网络/手机"],
];

const ALCOHOL_ITEM_RULES: [readonly string[], string][] = [
  [["啤酒", "beer", "lager", "ale"], "啤酒"],
  [["葡萄酒", "红酒", "白葡萄酒", "wine", "rosé", "rose wine"], "葡萄酒"],
  [["威士忌", "whisky", "whiskey", "白酒", "伏特加", "vodka", "金酒", "朗姆", "rum", "龙舌兰", "tequila"], "烈酒"],
];

const LINE_ITEM_RULES_BY_CATEGORY: Record<string, [readonly string[], string][]> = {
  Groceries: GROCERY_ITEM_RULES,
  // Dining has no per-item rules: every line of a meal receipt —
  // dishes, 茶位， HST, tip — carries the one meal subcategory.
  Shopping: SHOPPING_ITEM_RULES,
  "酒水": ALCOHOL_ITEM_RULES,
  "Kids & Education": KIDS_EDUCATION_ITEM_RULES,
  Entertainment: ENTERTAINMENT_ITEM_RULES,
  "Utilities & Subs": UTILITIES_ITEM_RULES,
};

export function classifyLineItem(nameInput: string, category: string): string {
  const name = nameInput.trim().toLowerCase();
  if (!name) return "";
  // A Dining line item is never classified by what it is — not even
  // the HST line. The meal is decided once for the whole receipt.
  if (category === "Dining") return "";
  if (name === "hst" || name === "tax" || name === "税" || name.includes("税费")) {
    return TAX_SUBCATEGORY;
  }
  const rules = LINE_ITEM_RULES_BY_CATEGORY[category];
  if (!rules) return "";
  for (const [words, sub] of rules) {
    if (words.some((w) => name.includes(w))) return sub;
  }
  return "";
}

const SUBCATEGORY_KEYWORD_RULES: Record<string, [readonly string[], string][]> = {
  // Dining is handled by suggestDiningSubcategory (meal, not kind).
  Shopping: [
    [["甜品", "马卡龙", "macaron", "dessert shop"], "甜品"],
    [["儿童服饰", "儿童服装", "孩子衣服", "孩子鞋", "儿童鞋", "club shop", "kids sweatpant", "kids sweater", "kids clothing", "children's clothing", "childrens clothing", "kids shoes", "children shoes"], "儿童服饰"],
    [["孩子", "儿童", "宝宝", "kids", "baby"], "孩子用品"],
    [["运动", "滑雪", "户外", "decathlon", "迪卡侬", "sports"], "运动户外"],
    [["电子", "手机", "电脑", "耳机", "electronics"], "电子产品"],
    [["衣物", "衣服", "鞋", "clothing", "shoes"], "衣物"],
    [["家居", "家具", "日用", "home"], "家居日用"],
  ],
  "Kids & Education": [
    [["营地", "夏令营", "冬令营", "春令营", "day camp", "summer camp", "march break camp", "camp program"], "营地项目"],
    [["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "preschool", "nursery school"], "学费与托育"],
    [["校园餐饮", "校内餐饮", "学校餐费", "meal plan", "campus dining", "school fees", "校园杂费"], "校园餐饮与杂费"],
    [["课外班", "兴趣班", "私教", "半私教", "补习", "swim school", "滑冰", "合唱", "游泳", "钢琴", "舞蹈", "足球课", "篮球课", "网球课", "skating", "learn to skate", "kids skating", "choir", "swim", "lesson", "tutoring", "private lesson", "semi-private", "课程"], "课外班与私教"],
  ],
  "酒水": [
    [["啤酒", "beer"], "啤酒"],
    [["葡萄酒", "红酒", "白葡萄酒", "wine"], "葡萄酒"],
    [["白酒", "威士忌", "伏特加", "烈酒", "whisky", "vodka", "liquor"], "烈酒"],
    [["lcbo", "beer store", "酒水", "酒类"], "其他酒水"],
  ],
  "Utilities & Subs": [
    // Bank penalties stay visible as their own subcategory (design-review scheme)
    // instead of disappearing into subscriptions or club dues.
    [["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "dishonoured", "dishonored", "罚金"], "银行手续费与罚金"],
    [["订阅", "subscription", "月费", "会员"], "订阅服务"],
    [["水电", "燃气", "hydro", "electric", "gas bill", "water bill"], "水电燃气"],
    [["网络", "手机", "宽带", "internet", "mobile", "rogers", "bell", "telus"], "网络/手机"],
  ],
  Entertainment: [
    [["俱乐部会费", "会费", "dues", "membership dues", "club dues"], "俱乐部会费"],
    [["活动与社交", "winter event", "outdoor skate", "social event", "club event", "俱乐部活动", "社交活动"], "活动与社交"],
    [["电影", "演出", "movie", "cinema", "concert"], "电影/演出"],
    [["彩票", "lotto", "olg", "游戏", "game"], "游戏"],
    [["书", "音乐", "book", "music"], "书影音"],
  ],
  Health: [
    [["药", "pharmacy", "shoppers drug"], "药品"],
    [["牙科", "门诊", "诊所", "dental", "clinic", "doctor"], "门诊/牙科"],
    [["健身", "gym", "fitness"], "健身"],
    [["保险", "insurance"], "保险"],
  ],
  Travel: [
    [["机票", "flight", "airline", "air canada"], "机票"],
    [["酒店", "住宿", "hotel", "airbnb"], "住宿"],
    [["门票", "ticket", "pass"], "门票活动"],
  ],
  Transport: [
    [["停车", "parking"], "停车"],
    [["罚单", "ticket", "fine"], "罚单"],
    [["维修", "保养", "repair", "maintenance"], "维修保养"],
    [["油费", "加油", "充电", "gas", "fuel", "charging", "chargepoint"], "油费/充电"],
    [["公交", "地铁", "ttc", "presto", "transit"], "公共交通"],
    [["保险", "牌照", "insurance", "licence", "license"], "保险/牌照"],
  ],
  Housing: [
    [["房租", "房贷", "rent", "mortgage"], "房租/房贷"],
    [["物业", "地税", "property tax", "condo fee"], "物业/地税"],
    [["维修", "repair"], "维修"],
    [["家具", "家电", "furniture", "appliance"], "家具家电"],
  ],
};

export function suggestSubcategory(
  category: string,
  merchantInput: string,
  noteInput: string,
  time?: string | null,
): string {
  if (category === "Dining") {
    return suggestDiningSubcategory(merchantInput, noteInput, time);
  }
  const rules = SUBCATEGORY_KEYWORD_RULES[category];
  if (!rules) return "";
  const combined = `${merchantInput} ${noteInput}`.trim().toLowerCase();
  for (const [words, sub] of rules) {
    if (words.some((w) => combined.includes(w))) return sub;
  }
  return "";
}

// ---------- smart category suggestion ----------
//
// Keyword rules over merchant + note, used ONLY as a default when no
// category was explicitly chosen (callers pass "Uncategorized" or omit
// the category). An explicit category is never overridden. When no rule
// matches, the suggestion is null and the entry stays Uncategorized /
// in the review inbox — no hard guessing.

const ALCOHOL_KEYWORDS = [
  "lcbo",
  "beer store",
  "liquor",
  "winery",
  "brewery",
  "wine",
  "beer",
  "酒庄",
  "酒水",
  "酒类",
  "啤酒",
  "葡萄酒",
  "红酒",
  "白酒",
  "洋酒",
] as const;

const DINING_MERCHANT_KEYWORDS = [
  "tim hortons",
  "dessert shop",
  "restaurant",
  "cafe",
  "café",
  "coffee",
  "bakery",
  "餐厅",
  "餐馆",
  "咖啡",
] as const;

const GROCERY_MERCHANT_KEYWORDS = [
  "foodmart",
  "grocery",
  "groceries",
  "supermarket",
  "超市",
  "菜市场",
] as const;

/** Note phrases for the kids' school lunch program (generic):
 * a strong, high-confidence Dining · 孩子午餐 signal on their own. */
const KIDS_LUNCH_NOTE_KEYWORDS = ["lunch program", "学校午餐", "孩子午餐"] as const;
/** Note phrases that clearly mean eating out / takeout. */
const DINING_NOTE_STRONG = ["food court", "热狗", "hot dog", "外卖", "餐饮"] as const;
/** Note phrases that clearly mean buying ingredients. */
const GROCERY_NOTE_KEYWORDS = ["买菜", "食材", "超市", "菜市场"] as const;
/** Generic meal words, weakest signal. */
const DINING_NOTE_GENERIC = [
  "lunch",
  "dinner",
  "breakfast",
  "午餐",
  "晚餐",
  "早餐",
  "午饭",
  "晚饭",
  "早饭",
  "早茶",
  "下午茶",
  "夜宵",
  "宵夜",
] as const;

function includesAny(text: string, words: readonly string[]): boolean {
  return words.some((w) => text.includes(w));
}

export type SpecificContentSuggestion = {
  category: ExpenseCategory;
  subcategory: string;
  basis: string;
};

const BANK_FEE_KEYWORDS = [
  "银行手续费",
  "退票费",
  "return item charge",
  "nsf",
  "non-sufficient",
  "overdraft fee",
  "bank fee",
  "dishonoured",
  "dishonored",
] as const;

const KIDS_COURSE_KEYWORDS = [
  "课外班",
  "兴趣班",
  "私教",
  "半私教",
  "补习",
  "swim school",
  "tutoring",
  "private lesson",
  "semi-private",
  "learn to skate",
  "beginner skating",
  "kids skating",
] as const;

const CHILD_CONTEXT_KEYWORDS = [
  "孩子",
  "儿童",
  "kids",
  "children",
  "junior",
  "kids skating",
  "swim school",
] as const;

const COURSE_CONTEXT_KEYWORDS = [
  ...KIDS_COURSE_KEYWORDS,
  "课程",
  "滑冰课",
  "合唱课",
  "游泳课",
  "钢琴课",
  "舞蹈课",
  "足球课",
  "篮球课",
  "网球课",
  "lesson",
  "class",
  "classes",
  "choir",
  "skating",
  "swim",
] as const;

/**
 * Content-first rules from the design-review scheme. A multi-purpose merchant
 * such as a club merchant must never be classified by merchant alone:
 * children's lessons, club dues, bank penalties, the Club Restaurant
 * restaurant, and Club Shop clothing each land in a different
 * category, while the merchant dimension still totals the club.
 * These rules therefore outrank a learned blanket merchant rule in
 * the smart suggestion engine. The school lunch program is the explicit
 * exception that stays Dining · 孩子午餐.
 */
export function specificContentSuggestion(
  merchantInput: string,
  noteInput: string,
  amountCents?: number,
  time?: string | null,
): SpecificContentSuggestion | null {
  const merchant = merchantInput.trim().toLowerCase();
  const note = noteInput.trim().toLowerCase();
  const combined = `${merchant} ${note}`;
  const club =
    merchant.includes("club") || combined.includes("俱乐部");

  if (
    includesAny(note, KIDS_LUNCH_NOTE_KEYWORDS)
  ) {
    return {
      category: "Dining",
      subcategory: "孩子午餐",
      basis: "学校午餐保持餐饮 · 孩子午餐",
    };
  }

  // Sweets bought as goods are not a meal:
  // Shopping · 甜品, never Dining — unless the note says it was a
  // sit-down meal （下午茶/早茶/…), which stays Dining by meal.
  const dessertShop =
    merchant.includes("dessert shop");
  const sweetGoods = includesAny(combined, ["马卡龙", "macaron", "甜品"]);
  const explicitMeal = DINING_MEAL_WORD_RULES.some(([words]) =>
    words.some((w) => combined.includes(w)),
  );
  if (
    (dessertShop && !explicitMeal) ||
    (sweetGoods && includesAny(combined, CHILD_CONTEXT_KEYWORDS))
  ) {
    return {
      category: "Shopping",
      subcategory: "甜品",
      basis: "甜品作为商品归购物 · 甜品，不算餐饮",
    };
  }

  if (combined.includes("club shop")) {
    return {
      category: "Shopping",
      subcategory: "儿童服饰",
      basis: "Club Shop 孩子衣服归购物 · 儿童服饰",
    };
  }

  if (combined.includes("club restaurant")) {
    // Dining by meal: the note/time decide, dish kinds never do.
    // No meal signal = "" （待确认）, not a kind fallback.
    return {
      category: "Dining",
      subcategory: suggestDiningSubcategory(merchantInput, noteInput, time),
      basis: "Club Restaurant 餐饮归餐饮，按餐次分",
    };
  }

  const bankFee = includesAny(combined, BANK_FEE_KEYWORDS);
  const clubDues =
    /\bdues\b/.test(combined) ||
    combined.includes("俱乐部会费") ||
    ((club || combined.includes("club") || combined.includes("俱乐部")) &&
      (combined.includes("会费") || combined.includes("membership")));
  if (bankFee && clubDues) {
    // A combined dues + returned-payment entry should be split by the
    // caller; if it arrives as one row, the amount tells which part
    // dominates (a $50 return charge vs. the monthly dues).
    const absAmount = Math.abs(amountCents ?? 0);
    if (absAmount > 0 && absAmount <= 10000) {
      return {
        category: "Utilities & Subs",
        subcategory: "银行手续费与罚金",
        basis: "银行退票费单独归账单与订阅 · 银行手续费与罚金",
      };
    }
    return {
      category: "Entertainment",
      subcategory: "俱乐部会费",
      basis: "俱乐部会费归娱乐 · 俱乐部会费",
    };
  }
  if (bankFee) {
    return {
      category: "Utilities & Subs",
      subcategory: "银行手续费与罚金",
      basis: "银行退票费归账单与订阅 · 银行手续费与罚金",
    };
  }
  if (clubDues) {
    return {
      category: "Entertainment",
      subcategory: "俱乐部会费",
      basis: "俱乐部会费归娱乐 · 俱乐部会费",
    };
  }

  const clubActivity =
    combined.includes("winter event") ||
    combined.includes("outdoor skate") ||
    combined.includes("活动与社交") ||
    combined.includes("俱乐部活动") ||
    combined.includes("社交活动") ||
    combined.includes("social event") ||
    combined.includes("club event");
  const lessonContext = includesAny(combined, [
    "私教",
    "半私教",
    "lesson",
    "class",
    "课程",
    "课外班",
    "兴趣班",
  ]);
  if (clubActivity && !lessonContext) {
    return {
      category: "Entertainment",
      subcategory: "活动与社交",
      basis: "俱乐部活动归娱乐 · 活动与社交",
    };
  }

  const kidsSubcategory = suggestSubcategory(
    "Kids & Education",
    merchantInput,
    noteInput,
  );
  const explicitKidsDomain =
    kidsSubcategory === "营地项目" ||
    kidsSubcategory === "学费与托育" ||
    kidsSubcategory === "校园餐饮与杂费";
  const clubKidsCourse =
    club &&
    (includesAny(combined, KIDS_COURSE_KEYWORDS) ||
      (includesAny(combined, ["skating", "choir", "swim", "滑冰", "合唱", "游泳"]) &&
        includesAny(combined, CHILD_CONTEXT_KEYWORDS)));
  const generalKidsCourse =
    includesAny(combined, CHILD_CONTEXT_KEYWORDS) &&
    includesAny(combined, COURSE_CONTEXT_KEYWORDS);
  if (explicitKidsDomain || clubKidsCourse || generalKidsCourse) {
    return {
      category: "Kids & Education",
      subcategory: kidsSubcategory || "课外班与私教",
      basis: `孩子教育支出归育儿教育 · ${kidsSubcategory || "课外班与私教"}`,
    };
  }

  if (
    includesAny(combined, [
      "儿童服饰",
      "儿童服装",
      "孩子衣服",
      "孩子鞋",
      "儿童鞋",
      "kids sweatpant",
      "kids sweater",
      "kids clothing",
      "children's clothing",
      "childrens clothing",
      "kids shoes",
      "children shoes",
    ])
  ) {
    return {
      category: "Shopping",
      subcategory: "儿童服饰",
      basis: "孩子衣服鞋帽仍归购物 · 儿童服饰",
    };
  }

  return null;
}

export function suggestExpenseCategory(
  merchantInput: string,
  noteInput: string,
): ExpenseCategory | null {
  const merchant = merchantInput.trim().toLowerCase();
  const note = noteInput.trim().toLowerCase();
  const combined = `${merchant} ${note}`;

  // club content rules first (school lunch, club sub-venues, kids'
  // education, bank penalties, children's clothing).
  const specific = specificContentSuggestion(merchantInput, noteInput);
  if (specific) return specific.category;

  // Alcohol wins next: an LCBO run is 酒水 even if the note mentions food.
  if (includesAny(combined, ALCOHOL_KEYWORDS)) return "酒水";

  // Costco is split by the note: food-court items are Dining, a normal
  // shop is Groceries.
  if (combined.includes("costco")) {
    return includesAny(note, DINING_NOTE_STRONG) ? "Dining" : "Groceries";
  }

  // A known merchant decides before generic note words, so a known grocer
  // receipt noted "买菜做午餐" stays Groceries.
  if (includesAny(merchant, DINING_MERCHANT_KEYWORDS)) return "Dining";
  if (includesAny(merchant, GROCERY_MERCHANT_KEYWORDS)) return "Groceries";

  if (includesAny(note, DINING_NOTE_STRONG)) return "Dining";
  if (includesAny(note, GROCERY_NOTE_KEYWORDS)) return "Groceries";
  if (includesAny(note, DINING_NOTE_GENERIC)) return "Dining";
  return null;
}

export const ACCOUNT_KINDS = [
  "cash",
  "investment",
  "credit_card",
  "liability",
] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

/** Kinds that add to net worth; credit_card and liability subtract. */
export function isAssetKind(kind: AccountKind): boolean {
  return kind === "cash" || kind === "investment";
}

// ---------- dynamic taxonomy seed ----------
//
// The taxonomy now lives in the database (categories / subcategories
// tables) so it can grow; these constants are only the seed for the 15
// base categories and the fallback if the tables are ever empty.
// Display names are pure Chinese and match the client's
// categoryLabel output; canonical keys stay English in the data.
// Colors are the light values of design-spec §3.3 (client tokens
// carry the dark pairs) — keep in sync with client/src/tokens.css.

export const CATEGORY_SEED: Record<
  string,
  { displayName: string; icon: string; color: string }
> = {
  Housing: { displayName: "居住", icon: "home", color: "#4E54C8" },
  Groceries: { displayName: "买菜", icon: "cart", color: "#658500" },
  Dining: { displayName: "餐饮", icon: "utensils", color: "#C85028" },
  "酒水": { displayName: "酒水", icon: "wine", color: "#A2845E" },
  Transport: { displayName: "交通", icon: "car", color: "#0E7FA8" },
  "Utilities & Subs": {
    displayName: "账单与订阅",
    icon: "zap",
    color: "#0E857F",
  },
  Shopping: { displayName: "购物", icon: "bag", color: "#B248DE" },
  Health: { displayName: "医疗", icon: "pill", color: "#C94063" },
  Travel: { displayName: "旅行", icon: "plane", color: "#C2439B" },
  Entertainment: {
    displayName: "娱乐",
    icon: "clapper",
    color: "#8B3A62",
  },
  "Kids & Education": {
    displayName: "育儿教育",
    icon: "graduation",
    color: "#6A4BE0",
  },
  Uncategorized: {
    displayName: "未分类",
    icon: "tag",
    color: "#8E8E93",
  },
  Salary: { displayName: "工资", icon: "briefcase", color: "#0B7A55" },
  "Other Income": {
    displayName: "其他收入",
    icon: "coins",
    color: "#0B7A55",
  },
  "Internal Transfer": {
    displayName: "转账",
    icon: "repeat",
    color: "#8E8E93",
  },
};

/** Fixed-bill whitelist (design-spec §6.4), mirrored from the client
 * data layer (client/src/lib.ts isFixedBill) — one list, two homes. */
export const FIXED_BILL_CATEGORIES: ReadonlySet<string> = new Set([
  "Housing",
  "Utilities & Subs",
  "Kids & Education",
]);

export function isFixedBill(category: string): boolean {
  return FIXED_BILL_CATEGORIES.has(category);
}

/** Display names seeded before the pure-Chinese rename. A database
 * still carrying one of these exact values gets upgraded to the new
 * seed display name once; a name the user chose themselves is never
 * overwritten. Canonical keys and transactions are untouched, and the
 * English key remains a search alias. */
export const LEGACY_CATEGORY_DISPLAY_NAMES: Record<string, readonly string[]> = {
  Housing: ["居住 Housing"],
  Groceries: ["买菜 Groceries"],
  Dining: ["餐饮 Dining"],
  Transport: ["交通 Transport"],
  "Utilities & Subs": ["Utilities & Subs"],
  Shopping: ["购物 Shopping"],
  Health: ["医疗 Health"],
  Travel: ["旅行 Travel"],
  Entertainment: ["娱乐 Entertainment"],
  "Kids & Education": ["Kids & Education"],
  Uncategorized: ["未分类 Uncategorized"],
  Salary: ["工资 Salary"],
  "Other Income": ["其他收入 Other Income"],
  "Internal Transfer": ["转账 Internal Transfer"],
};

/** Auto-created categories default to the 其他 grey (design-spec
 * §3.3 rule 4); a real color is added by amending the spec table. */
export const NEW_CATEGORY_COLORS = ["#8E8E93"] as const;

// ---------- layered keyword category suggestion ----------
//
// Broader merchant/note keyword coverage for categories the original
// suggestExpenseCategory did not know. Confidence is 'medium': a real
// signal, but weaker than a merchant rule or the user's own history.

const CATEGORY_KEYWORD_RULES: [readonly string[], string][] = [
  [
    ["学费", "托育", "幼儿园", "tuition", "daycare", "childcare", "课外班", "兴趣班", "私教", "半私教", "补习", "swim school", "夏令营", "冬令营", "day camp", "summer camp", "校园餐饮", "meal plan"],
    "Kids & Education",
  ],
  [
    ["银行手续费", "退票费", "return item charge", "nsf", "non-sufficient", "overdraft fee", "bank fee", "toronto hydro", "hydro", "enbridge", "水电", "燃气费", "rogers", "bell", "telus", "fido", "koodo", "internet", "宽带", "手机话费", "netflix", "spotify", "订阅", "subscription", "icloud", "会员费"],
    "Utilities & Subs",
  ],
  [
    ["停车", "parking", "加油", "油费", "充电", "supercharger", "chargepoint", "ttc", "presto", "地铁", "公交", "uber", "lyft", "出租车", "taxi", "407", "toll"],
    "Transport",
  ],
  [
    ["药房", "pharmacy", "shoppers drug", "牙科", "dental", "诊所", "clinic", "医院", "hospital", "眼镜", "optical", "健身房", "gym"],
    "Health",
  ],
  [
    ["机票", "air canada", "westjet", "airline", "酒店", "hotel", "airbnb", "booking.com", "expedia", "旅行", "travel"],
    "Travel",
  ],
  [
    ["俱乐部会费", "club dues", "membership dues", "活动与社交", "电影", "cinema", "cineplex", "演出", "concert", "门票", "游戏", "game", "steam", "彩票", "lotto", "olg"],
    "Entertainment",
  ],
  [
    ["房租", "房贷", "rent", "mortgage", "物业费", "condo fee", "地税", "property tax"],
    "Housing",
  ],
  [
    ["club shop", "儿童服饰", "儿童服装", "孩子衣服", "dessert shop", "马卡龙", "macaron", "甜品", "amazon", "ikea", "宜家", "walmart", "best buy", "apple store", "服装", "衣物", "购物", "shopping"],
    "Shopping",
  ],
  [
    ["club restaurant"],
    "Dining",
  ],
];

export type KeywordSuggestion = {
  category: string;
  subcategory: string;
  confidence: "high" | "medium" | "low";
  basis: string;
};

/**
 * Generic keyword layer of the smart suggestion: alcohol / Costco /
 * known dining & grocery merchants are strong signals; the broader
 * category keyword table is medium; a bare meal word in the note is a
 * weak guess and reported as low confidence so the inbox can flag it.
 */
export function keywordCategorySuggestion(
  merchantInput: string,
  noteInput: string,
  time?: string | null,
): KeywordSuggestion | null {
  const merchant = merchantInput.trim().toLowerCase();
  const note = noteInput.trim().toLowerCase();
  const combined = `${merchant} ${note}`;

  const specific = specificContentSuggestion(
    merchantInput,
    noteInput,
    undefined,
    time,
  );
  if (specific) {
    return {
      category: specific.category,
      subcategory: specific.subcategory,
      confidence: "high",
      basis: specific.basis,
    };
  }

  const strong = suggestExpenseCategory(merchantInput, noteInput);
  if (strong !== null) {
    // The strong layer's weakest branch is a generic meal word in the
    // note alone; merchant-driven matches are high confidence.
    const kidsLunch =
        includesAny(note, KIDS_LUNCH_NOTE_KEYWORDS);
    const merchantDriven =
      kidsLunch ||
      includesAny(merchant, ALCOHOL_KEYWORDS) ||
      merchant.includes("costco") ||
      includesAny(merchant, DINING_MERCHANT_KEYWORDS) ||
      includesAny(merchant, GROCERY_MERCHANT_KEYWORDS) ||
      includesAny(combined, ALCOHOL_KEYWORDS);
    return {
      category: strong,
      subcategory: suggestSubcategory(strong, merchantInput, noteInput, time),
      confidence: merchantDriven ? "high" : "low",
      basis: kidsLunch
        ? "孩子的 lunch program，分到餐饮 · 孩子午餐"
        : merchantDriven
          ? "按商户判断"
          : "只凭备注里的词猜测，把握不高，确认一下",
    };
  }
  for (const [words, category] of CATEGORY_KEYWORD_RULES) {
    if (words.some((w) => combined.includes(w))) {
      return {
        category,
        subcategory: suggestSubcategory(category, merchantInput, noteInput, time),
        confidence: "medium",
        basis: "按商户和内容判断",
      };
    }
  }
  return null;
}

// ---------- new-category domain signals ----------
//
// Life domains the base taxonomy does not cover. When an expense matches
// a signal but no existing category/subcategory fits, the suggestion
// engine may PROPOSE creating the category/subcategory — restrained:
// only when the same signal has appeared at least twice, or the amount
// is significant, and never when a near-synonym already exists.

export type DomainSignal = {
  keywords: readonly string[];
  kind: "category" | "subcategory";
  /** For kind='category': the proposed category name. For
   * kind='subcategory': the parent category the new subcategory
   * belongs under. */
  category: string;
  /** The proposed name (category name, or subcategory name). */
  name: string;
  /** Default subcategory for a transaction filed under a new category. */
  defaultSubcategory: string;
  /** Names that mean "this already exists" — checked against existing
   * category names, display names, and subcategory names. */
  synonyms: readonly string[];
  icon: string;
  color: string;
};

export const DOMAIN_SIGNALS: readonly DomainSignal[] = [
  {
    keywords: [
      "宠物", "pet valu", "petsmart", "pet store", "猫粮", "狗粮", "猫砂",
      "兽医", "veterinary", "pet",
    ],
    kind: "category",
    category: "宠物",
    name: "宠物",
    defaultSubcategory: "宠物用品",
    synonyms: ["宠物", "宠物用品", "猫狗", "猫", "狗", "pet"],
    icon: "paw",
    color: "#FF9500",
  },
  {
    // Kids & Education is a base category under the design-review scheme; this
    // signal remains only so older proposal rows resolve to the same
    // domain and the engine never proposes a duplicate “教育” category.
    keywords: [
      "学费", "托育", "兴趣班", "课外班", "补习", "幼儿园学费", "tuition",
      "daycare", "childcare", "swim school", "夏令营", "day camp",
    ],
    kind: "category",
    category: "Kids & Education",
    name: "Kids & Education",
    defaultSubcategory: "学费与托育",
    synonyms: [
      "kids & education",
      "kids and education",
      "孩子教育",
      "学费与托育",
      "课外班与私教",
    ],
    icon: "graduation",
    color: "#6A4BE0",
  },
  {
    keywords: ["装修", "建材", "renovation", "翻新", "油漆工", "地板安装"],
    kind: "subcategory",
    category: "Housing",
    name: "装修",
    defaultSubcategory: "",
    synonyms: ["装修"],
    icon: "hammer",
    color: "#5856D6",
  },
];

/** A single unmatched expense at or above this amount is important
 * enough to justify proposing a new category on first sight. */
export const NEW_CATEGORY_AMOUNT_THRESHOLD_CENTS = 20000;
/** Otherwise the same signal must appear at least this many times. */
export const NEW_CATEGORY_MIN_OCCURRENCES = 2;
