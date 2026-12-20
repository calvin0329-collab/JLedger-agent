// Client-side mirror of the base taxonomy (server enforces the same list).
// design-review scheme: Kids & Education is its own category; 酒水 stays top-level
// and the school lunch program stays Dining · 孩子午餐. Dining subcategories are
// meals, not dish kinds (owner, 2026-12-20); Sweets bought as goods are Shopping · 甜品.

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

export type TxType = "expense" | "income" | "transfer";
export type AccountKind = "cash" | "investment" | "credit_card" | "liability";

export function categoriesForType(type: TxType): readonly string[] {
  if (type === "expense") return EXPENSE_CATEGORIES;
  if (type === "income") return INCOME_CATEGORIES;
  return [TRANSFER_CATEGORY];
}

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

export const TAX_SUBCATEGORY = "税费";

export function subcategoriesForCategory(category: string): readonly string[] {
  return SUBCATEGORIES[category] ?? [];
}

export type LineItem = {
  name: string;
  subcategory: string;
  quantity?: number;
  unitPriceCents?: number;
  amountCents: number;
};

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

// Dining classifies by meal, never by dish kind (mirror of
// server/src/constants.ts): explicit meal words first, then a
// coffee/drink purchase stays 咖啡奶茶, then the time decides
// （约11点前早餐、11–15午餐、17–21晚餐、21后夜宵；15–17 留空）.
// 早茶/下午茶 are never guessed from the clock.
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
  if (merchant.includes("tim hortons")) return "咖啡奶茶";
  return "";
}

const SHOPPING_ITEM_RULES: [readonly string[], string][] = [
  [["甜品", "马卡龙", "macaron", "dessert shop", "蛋糕", "cake"], "甜品"],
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
  // A Dining line is never classified by what it is — not even HST.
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

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

// Mirror of the server smart-suggestion rules (server/src/constants.ts):
// keyword defaults applied only when the user has not picked a category
// themselves; null means "no confident suggestion, leave Uncategorized".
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
const DINING_NOTE_STRONG = ["food court", "热狗", "hot dog", "外卖", "餐饮"] as const;
const GROCERY_NOTE_KEYWORDS = ["买菜", "食材", "超市", "菜市场"] as const;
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

/** Mirror of the server design-review content-first rules. */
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
  // Sweets bought as goods are Shopping · 甜品, never
  // Dining — unless the note says it was a sit-down meal.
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

  const specific = specificContentSuggestion(merchantInput, noteInput);
  if (specific) return specific.category;
  if (includesAny(combined, ALCOHOL_KEYWORDS)) return "酒水";
  if (combined.includes("costco")) {
    return includesAny(note, DINING_NOTE_STRONG) ? "Dining" : "Groceries";
  }
  if (includesAny(merchant, DINING_MERCHANT_KEYWORDS)) return "Dining";
  if (includesAny(merchant, GROCERY_MERCHANT_KEYWORDS)) return "Groceries";
  if (includesAny(note, DINING_NOTE_STRONG)) return "Dining";
  if (includesAny(note, GROCERY_NOTE_KEYWORDS)) return "Groceries";
  if (includesAny(note, DINING_NOTE_GENERIC)) return "Dining";
  return null;
}

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  cash: "现金",
  investment: "投资",
  credit_card: "信用卡",
  liability: "负债",
};

/** "$1,234.56" from integer cents; sign shown when negative. */
export function fmtMoney(cents: number): string {
  const sign = cents < 0 ? "−" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rest = abs % 100;
  return `${sign}$${dollars.toLocaleString("en-CA")}.${String(rest).padStart(2, "0")}`;
}

/** Parse a user-typed dollar string ("100", "25.50") into cents, or null. */
export function parseDollarsToCents(text: string): number | null {
  const t = text.trim().replace(/[$,]/g, "");
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [whole = "0", frac = ""] = t.split(".");
  return Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, "0") || "0", 10);
}

/** Signed variant for refund offsets: "-50", "−50.00" → -5000. */
export function parseSignedDollarsToCents(text: string): number | null {
  const t = text.trim().replace(/−/g, "-");
  if (!t) return null;
  const negative = t.startsWith("-");
  const cents = parseDollarsToCents(negative ? t.slice(1) : t);
  if (cents === null) return null;
  return negative ? -cents : cents;
}

export function centsToDollarInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function todayDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y = "", m = ""] = month.split("-");
  return `${y} 年 ${Number.parseInt(m, 10)} 月`;
}

/** Days elapsed in the month counting today when it is the current month. */
export function daysElapsed(month: string): number {
  const now = new Date();
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const daysIn = new Date(y, m, 0).getDate();
  if (now.getFullYear() === y && now.getMonth() + 1 === m) return now.getDate();
  if (new Date(y, m - 1, 1) > now) return 0;
  return daysIn;
}

export function daysInMonth(month: string): number {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

export function weekdayOf(dateStr: string): number {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

// ---------- category display metadata (redesign spec §2) ----------
//
// The taxonomy itself is unchanged (the lists above are the source of
// truth); this only adds the Chinese display name, icon-tile color, and
// lucide icon name used by the new UI.

export type CategoryMeta = { zh: string; color: string; icon: string };

/** The one category color table for the whole app (design-spec §3.3):
 * a category keeps its own color everywhere and rank never recolors
 * it. Values are tokens.css variables so light/dark pairs switch with
 * the system; tiles are solid category color + white glyph (§3.3
 * hard rule). server/src/constants.ts CATEGORY_SEED mirrors the
 * light values for seeding. */
export const CATEGORY_META: Record<string, CategoryMeta> = {
  Housing: { zh: "居住", color: "var(--cat-housing)", icon: "home" },
  Groceries: { zh: "买菜", color: "var(--cat-groceries)", icon: "cart" },
  Dining: { zh: "餐饮", color: "var(--cat-dining)", icon: "utensils" },
  "酒水": { zh: "酒水", color: "var(--cat-alcohol)", icon: "wine" },
  Transport: { zh: "交通", color: "var(--cat-transport)", icon: "car" },
  "Utilities & Subs": { zh: "账单与订阅", color: "var(--cat-utilities)", icon: "zap" },
  Shopping: { zh: "购物", color: "var(--cat-shopping)", icon: "bag" },
  Health: { zh: "医疗", color: "var(--cat-health)", icon: "pill" },
  Travel: { zh: "旅行", color: "var(--cat-travel)", icon: "plane" },
  Entertainment: { zh: "娱乐", color: "var(--cat-entertainment)", icon: "clapper" },
  "Kids & Education": {
    zh: "育儿教育",
    color: "var(--cat-kids)",
    icon: "graduation",
  },
  "人情往来": { zh: "人情往来", color: "var(--cat-gifts)", icon: "gift" },
  "生意支出": { zh: "生意支出", color: "var(--cat-business)", icon: "briefcase" },
  "其他": { zh: "其他", color: "var(--cat-other)", icon: "tag" },
  Uncategorized: { zh: "未分类", color: "var(--cat-other)", icon: "tag" },
  Salary: { zh: "工资", color: "var(--income)", icon: "briefcase" },
  "Other Income": { zh: "其他收入", color: "var(--income)", icon: "coins" },
  "Internal Transfer": { zh: "转账", color: "var(--cat-other)", icon: "repeat" },
};

/** Categories outside the table (user-created, no stored color)
 * default to the 其他 grey (design-spec §3.3 rule 4) — never a
 * hastily invented new color. */
export function categoryColorForName(_name: string): string {
  return "var(--cat-other)";
}

export function categoryMeta(category: string): CategoryMeta {
  return (
    CATEGORY_META[category] ?? {
      zh: "",
      color: categoryColorForName(category),
      icon: "tag",
    }
  );
}

/** Pure-Chinese display name (买菜 / 账单与订阅 / 育儿教育 …). The
 * canonical English key stays in the data and remains a search alias
 * server-side; it never shows in the UI. User-created categories show
 * their own name as-is. */
export function categoryLabel(category: string): string {
  const meta = categoryMeta(category);
  if (meta.zh) return meta.zh;
  return category;
}

/** "2026-12" → "2026年12月" */
export function monthTitle(month: string): string {
  const [y = "", m = ""] = month.split("-");
  return `${y}年${Number.parseInt(m, 10)}月`;
}

/** "2026-12" → "12月" */
export function monthShort(month: string): string {
  const [, m = ""] = month.split("-");
  return `${Number.parseInt(m, 10)}月`;
}

/** Days left in the month NOT counting today (spec §5.7 denominator).
 * Past months: 0. Future months: the whole month. */
export function daysRemainingExcludingToday(month: string): number {
  const now = new Date();
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const total = new Date(y, m, 0).getDate();
  if (now.getFullYear() === y && now.getMonth() + 1 === m) {
    return total - now.getDate();
  }
  if (new Date(y, m - 1, 1) > now) return total;
  return 0;
}

/** Categories whose cap is a fixed bill paid in one go (rent/mortgage,
 * utilities & subscriptions, kids' tuition & lessons). Reaching the
 * cap there means "paid", not "about to overspend", so the bar never
 * turns orange for them — only a real overspend is red. */
export const FIXED_BILL_CATEGORIES: ReadonlySet<string> = new Set([
  "Housing", // 居住
  "Utilities & Subs", // 账单与订阅
  "Kids & Education", // 育儿教育
]);

/** The fixed-bill whitelist lives here in the data layer
 * (design-spec §6.4); the UI must not keep its own copy. */
export function isFixedBill(category: string): boolean {
  return FIXED_BILL_CATEGORIES.has(category);
}

/** True when a fixed category has essentially reached its cap without
 * exceeding it — the bill is paid off for the month. */
export function isBudgetPaidOff(
  category: string,
  spentCents: number,
  limitCents: number,
): boolean {
  return (
    isFixedBill(category) &&
    limitCents > 0 &&
    spentCents <= limitCents &&
    spentCents >= limitCents * 0.99
  );
}

/** Progress-bar fill (design-spec §6.4): the category's own color
 * normally, --danger only once over the cap. Pace is words, not a
 * recolor; green/orange never mean "healthy"/"warning" here. */
export function budgetBarColor(
  spentCents: number,
  limitCents: number,
  categoryColor: string = "var(--accent)",
): string {
  if (limitCents > 0 && spentCents > limitCents) return "var(--danger)";
  return categoryColor;
}

/** True only for the calendar month containing today — time-progress
 * ticks/dots render only then (a past month has no "today" on it). */
export function isCurrentMonth(month: string): boolean {
  return month === currentMonth();
}

/** Fraction of the month already elapsed (today included), 0–1 —
 * the white time-progress tick on budget bars and the ring dot. */
export function monthTimeProgress(month: string): number {
  const total = daysInMonth(month);
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, daysElapsed(month) / total));
}

/** Daily allowance (design-spec §6.1/§6.4): the one calculation the
 * overview state sentence and the budget main card share, so both
 * pages always quote the same number on the same day. Days left
 * excludes today (the last day still counts as one); a past month
 * has no allowance left to quote. */
export function dailyAllowance(
  month: string,
  budgetCents: number,
  spentCents: number,
  today: Date = new Date(),
): {
  remainingCents: number;
  overCents: number;
  daysLeft: number;
  perDayCents: number | null;
} {
  const remainingCents = budgetCents - spentCents;
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const total = daysInMonth(month);
  const todayMonth = today.getFullYear() * 12 + today.getMonth();
  const targetMonth = y * 12 + (m - 1);
  const daysLeft =
    targetMonth < todayMonth
      ? 0
      : targetMonth > todayMonth
        ? total
        : Math.max(1, total - today.getDate());
  return {
    remainingCents,
    overCents: Math.max(0, -remainingCents),
    daysLeft,
    perDayCents:
      daysLeft > 0 && remainingCents >= 0
        ? Math.floor(remainingCents / daysLeft)
        : null,
  };
}

// ---------- "需要注意" rules (design-spec §6.1) ----------
// Pure functions over confirmed totals only; pending rows reach the
// card solely through pendingAlert's count/total.

export const PACE_MIN_DAY = 8;
export const PACE_MIN_CENTS = 5000;
export const PACE_GAP = 0.15;

export function pendingAlert(
  count: number,
  totalCents: number,
): { count: number; totalCents: number } | null {
  return count > 0 ? { count, totalCents } : null;
}

export type OverspendAlert = {
  /** null = the whole month is over the monthly budget. */
  category: string | null;
  overCents: number;
};

export function overspendAlerts(
  rows: readonly { category: string; spentCents: number; limitCents: number | null }[],
  monthlyBudgetCents: number | null,
  totalSpentCents: number,
): OverspendAlert[] {
  const out: OverspendAlert[] = [];
  for (const row of rows) {
    if (row.limitCents !== null && row.limitCents > 0 && row.spentCents > row.limitCents) {
      out.push({ category: row.category, overCents: row.spentCents - row.limitCents });
    }
  }
  out.sort((a, b) => b.overCents - a.overCents);
  if (monthlyBudgetCents !== null && totalSpentCents > monthlyBudgetCents) {
    out.push({ category: null, overCents: totalSpentCents - monthlyBudgetCents });
  }
  return out;
}

/** Ahead-of-pace gate (§6.1 rule 3): past day 7, more than $50
 * spent, not a fixed bill, capped, and used-ratio at least 15
 * points ahead of the month's time progress. Returns the gap
 * (0.15 = 15 points) or null when any gate fails. */
export function isAheadOfPace(args: {
  category: string;
  spentCents: number;
  limitCents: number | null;
  month: string;
  today?: Date;
}): number | null {
  const today = args.today ?? new Date();
  const [y = 1970, m = 1] = args.month.split("-").map(Number);
  if (today.getFullYear() !== y || today.getMonth() + 1 !== m) return null;
  if (today.getDate() < PACE_MIN_DAY) return null;
  if (args.spentCents <= PACE_MIN_CENTS) return null;
  if (isFixedBill(args.category)) return null;
  if (args.limitCents === null || args.limitCents <= 0) return null;
  if (args.spentCents > args.limitCents) return null; // overspend rule owns it
  const used = args.spentCents / args.limitCents;
  const elapsed = today.getDate() / daysInMonth(args.month);
  const gap = used - elapsed;
  return gap >= PACE_GAP ? gap : null;
}

type SplitTx = {
  subcategory: string;
  lineItems: readonly { subcategory: string }[];
};

/** How a transaction's subcategory reads in list subtitles:
 * several distinct line-item subcategories → "" (the list shows the
 * category alone; the split itself is visible in the grouped detail);
 * one → that subcategory; none → the row subcategory or "". */
export function splitLabel(tx: SplitTx): string {
  const distinct = [
    ...new Set(
      tx.lineItems.map((i) => i.subcategory).filter((s) => s !== ""),
    ),
  ];
  if (distinct.length >= 2) return "";
  if (distinct.length === 1) {
    const only = distinct[0] ?? "";
    if (only !== TAX_SUBCATEGORY) return only;
    return tx.subcategory || only;
  }
  return tx.subcategory;
}

export type LineItemGroup = {
  subcategory: string;
  items: LineItem[];
  subtotal: number;
};

/** Line items grouped by subcategory in first-appearance order (the
 * 税费 items form their own group like any other), each group carrying
 * its subtotal — the shape the transaction detail renders: a group
 * subtitle, then the things bought under it. Items without a
 * subcategory group under 待细分. */
export function groupLineItems(items: readonly LineItem[]): LineItemGroup[] {
  const order: string[] = [];
  const map = new Map<string, LineItem[]>();
  for (const item of items) {
    const key = item.subcategory || "待细分";
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)?.push(item);
  }
  return order.map((subcategory) => {
    const groupItems = map.get(subcategory) ?? [];
    return {
      subcategory,
      items: groupItems,
      subtotal: groupItems.reduce((s, i) => s + i.amountCents, 0),
    };
  });
}

/** "× 2 · 单价 $3.50" style meta for one line item; "" when the receipt
 * recorded neither a quantity nor a unit price. */
export function lineItemMeta(item: LineItem): string {
  const parts: string[] = [];
  if (item.quantity !== undefined) parts.push(`× ${item.quantity}`);
  if (item.unitPriceCents !== undefined)
    parts.push(`单价 ${fmtMoney(item.unitPriceCents)}`);
  return parts.join(" · ");
}

/** "12月11日 周五" style group heading for a YYYY-MM-DD date. */
export function dayHeading(dateStr: string): string {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  const wd = WEEKDAY_LABELS[new Date(y, m - 1, d).getDay()] ?? "";
  return `${m}月${d}日 周${wd}`;
}

export function isToday(dateStr: string): boolean {
  return dateStr === todayDate();
}

// ---------- refund offset pairs ----------
//
// A refund is a negative expense in the same category/subcategory as
// the original purchase, never income. When the two legs are both in
// view they form a pair the UI can fold/grey as
// 「已全额退款 · 净额 $0」 while keeping both original rows reachable.

export type RefundPairTx = {
  id: number;
  type: string;
  amountCents: number;
  merchant: string;
  category: string;
  subcategory: string;
  date: string;
  note: string;
};

export type RefundPair<T extends RefundPairTx> = {
  key: string;
  positive: T;
  negative: T;
};

function dateDistanceDays(a: string, b: string): number {
  const [ay = 1970, am = 1, ad = 1] = a.split("-").map(Number);
  const [by = 1970, bm = 1, bd = 1] = b.split("-").map(Number);
  return Math.abs(
    Math.round(
      (Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000,
    ),
  );
}

export function findRefundPairs<T extends RefundPairTx>(
  items: readonly T[],
): { pairs: RefundPair<T>[]; pairedIds: Set<number> } {
  const positives = items.filter(
    (t) => t.type === "expense" && t.amountCents > 0,
  );
  const negatives = items.filter(
    (t) => t.type === "expense" && t.amountCents < 0,
  );
  const usedPositiveIds = new Set<number>();
  const pairs: RefundPair<T>[] = [];

  for (const negative of negatives) {
    const refundSignal = /退款|冲销|refund|reversal|credit memo/i.test(
      negative.note,
    );
    const candidates = positives
      .filter((positive) => {
        if (usedPositiveIds.has(positive.id)) return false;
        if (positive.amountCents !== -negative.amountCents) return false;
        if (
          positive.merchant.trim().toLowerCase() !==
          negative.merchant.trim().toLowerCase()
        ) {
          return false;
        }
        if (positive.category !== negative.category) return false;
        if (positive.subcategory !== negative.subcategory) return false;
        if (dateDistanceDays(positive.date, negative.date) > 62) return false;
        if (refundSignal) return true;
        // Without an explicit refund word, require a shared distinctive
        // latin token (e.g. Swim School) so equal amounts do not fold by
        // coincidence.
        const tokens = (text: string) =>
          new Set(
            text
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter(
                (w) =>
                  w.length >= 4 &&
                  !["club", "member", "charge"].includes(w),
              ),
          );
        const positiveTokens = tokens(`${positive.merchant} ${positive.note}`);
        const negativeTokens = tokens(`${negative.merchant} ${negative.note}`);
        return [...negativeTokens].some((w) => positiveTokens.has(w));
      })
      .sort(
        (a, b) =>
          dateDistanceDays(a.date, negative.date) -
          dateDistanceDays(b.date, negative.date),
      );
    const positive = candidates[0];
    if (!positive) continue;
    usedPositiveIds.add(positive.id);
    pairs.push({
      key: `refund-${positive.id}-${negative.id}`,
      positive,
      negative,
    });
  }

  const pairedIds = new Set<number>();
  for (const pair of pairs) {
    pairedIds.add(pair.positive.id);
    pairedIds.add(pair.negative.id);
  }
  return { pairs, pairedIds };
}
