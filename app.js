// ============================================================
//  HOME ROUTINE PLANNER — app.js
//  Pure vanilla JS. Content loaded via fetch() at runtime.
// ============================================================

// ── SECTION 1: App Constants (logic, not content) ─────────────

const DAYS = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"
];

// Cook-day patterns per frequency (indices into DAYS, 0=Mon … 6=Sun)
const COOK_DAY_PATTERNS = {
  2: [2, 5],
  3: [1, 3, 5],
  4: [1, 3, 4, 6],
  5: [1, 2, 3, 4, 6]
};

// Preferred day for delivery nights (Fri first, then Sat, etc.)
const DELIVERY_PREFERENCE = [4, 5, 6, 0, 1, 2, 3];

// Category display order for shopping lists
const CATEGORY_KEYS = [
  "produce", "meat_fish", "dairy", "bakery", "pantry", "snacks", "other"
];

const STORAGE_KEY     = "hrp_state";
const ADMIN_KEY       = "hrp_custom_recipes";
const LANG_KEY        = "hrp_lang";
const DEFAULT_LANG    = "en";
const SUPPORTED_LANGS = ["en", "ru"];

// Module-level content reference (populated by loadContent)
let CONTENT = null;


// ── SECTION 2: Content Loading ────────────────────────────────

async function fetchJson(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Content not found: ${path}`);
  return r.json();
}

async function fetchJsonWithFallback(path, fallbackPath) {
  try {
    return await fetchJson(path);
  } catch {
    return await fetchJson(fallbackPath);
  }
}

async function loadContent(lang) {
  const base = "content";
  const fallback = DEFAULT_LANG;

  const [
    recipesBase,
    recipesTrans,
    pantryBase,
    pantryTrans,
    cleaningDef,
    laundryDef,
    routinesTrans,
    uiStrings
  ] = await Promise.all([
    fetchJson(`${base}/recipes/base.json`),
    fetchJsonWithFallback(`${base}/translations/recipes/${lang}.json`,   `${base}/translations/recipes/${fallback}.json`),
    fetchJson(`${base}/pantry/base.json`),
    fetchJsonWithFallback(`${base}/translations/pantry/${lang}.json`,    `${base}/translations/pantry/${fallback}.json`),
    fetchJson(`${base}/routines/cleaning.json`),
    fetchJson(`${base}/routines/laundry.json`),
    fetchJsonWithFallback(`${base}/translations/routines/${lang}.json`,  `${base}/translations/routines/${fallback}.json`),
    fetchJsonWithFallback(`${base}/ui/${lang}.json`,                     `${base}/ui/${fallback}.json`)
  ]);

  return {
    recipes:      buildMealLibrary(recipesBase, recipesTrans, pantryBase, pantryTrans),
    recipesBase,
    recipesTrans,
    staples:      buildStaples(pantryBase, pantryTrans),
    cleaningDef,
    laundryDef,
    pantryBase,
    pantryTrans,
    routinesTrans,
    ui:           uiStrings,
    lang
  };
}

// ── 2a. Build meal library from base + translations ──

function buildMealLibrary(recipesBase, recipesTrans, pantryBase, pantryTrans) {
  return Object.entries(recipesBase).map(([id, recipe]) => {
    const trans = recipesTrans[id] || {};
    return {
      id,
      name: trans.name || id,
      tags: recipe.tags || [],
      time: recipe.time,
      ingredients: recipe.ingredients.map(ing =>
        resolveIngredient(ing, pantryBase, pantryTrans)
      )
    };
  });
}

function resolveIngredient(ing, pantryBase, pantryTrans) {
  const name     = (pantryTrans.items && pantryTrans.items[ing.item]) || ing.item;
  const category = (pantryBase.item_categories && pantryBase.item_categories[ing.item]) || "other";
  const catLabel = (pantryTrans.categories && pantryTrans.categories[category]) || category;
  const qty      = formatQty(ing.qty, ing.unit, pantryTrans);

  return { item: ing.item, name, qty, rawQty: ing.qty, unit: ing.unit, category, categoryLabel: catLabel };
}

function formatQty(qty, unit, pantryTrans) {
  if (qty === null || qty === undefined) {
    const unitLabel = (pantryTrans.units && pantryTrans.units[unit]) || unit || "";
    return unitLabel;
  }
  const unitLabel = (pantryTrans.units && pantryTrans.units[unit]) || unit || "";
  if (!unitLabel || unit === "count") return String(qty);
  // For unit strings that are suffix (g, ml, tbsp etc.) glue directly
  const suffixUnits = ["g", "ml", "L", "г", "мл", "л"];
  if (suffixUnits.includes(unitLabel)) return `${qty}${unitLabel}`;
  return `${qty} ${unitLabel}`;
}

// ── 2b. Build staples list from pantry base ──

function buildStaples(pantryBase, pantryTrans) {
  return (pantryBase.staples || []).map(s => {
    const name     = (pantryTrans.items && pantryTrans.items[s.item]) || s.item;
    const category = (pantryBase.item_categories && pantryBase.item_categories[s.item]) || "other";
    const catLabel = (pantryTrans.categories && pantryTrans.categories[category]) || category;
    const qty      = formatQty(s.qty, s.unit, pantryTrans);
    return { item: s.item, name, qty, rawQty: s.qty, unit: s.unit, category, categoryLabel: catLabel, trip: s.trip };
  });
}

// ── 2c. Translate a routine task key ──

function t(key, content) {
  if (!content) return key;
  return (content.ui && content.ui[key]) || (content.routinesTrans && content.routinesTrans[key]) || key;
}

function tUI(key) {
  return (CONTENT && CONTENT.ui && CONTENT.ui[key]) || key;
}


// ── SECTION 3: State & localStorage ──────────────────────────

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch { /* storage unavailable */ }
}

function loadLang() {
  return localStorage.getItem(LANG_KEY) || DEFAULT_LANG;
}

function saveLang(lang) {
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* noop */ }
}

function hasProfile(state) { return !!(state && state.profile); }
function hasPlan(state)    { return !!(state && state.plan); }


// ── SECTION 4: Setup Form ──────────────────────────────────────

function serializeForm(form) {
  const data = new FormData(form);
  return {
    adults:             parseInt(data.get("adults"), 10),
    children:           parseInt(data.get("children"), 10),
    workStyle:          data.get("workStyle"),
    cookingFrequency:   parseInt(data.get("cookingFrequency"), 10),
    cleaningPreference: data.get("cleaningPreference"),
    hasDishwasher:      data.get("hasDishwasher") === "yes",
    hasWashingMachine:  data.get("hasWashingMachine") === "yes"
  };
}

function populateFormFromProfile(form, profile) {
  const setSelect = (name, value) => {
    const el = form.elements[name];
    if (el) el.value = String(value);
  };
  const setRadio = (name, value) => {
    const els = form.elements[name];
    if (!els) return;
    for (const el of els) el.checked = el.value === String(value);
  };
  setSelect("adults",           profile.adults);
  setSelect("children",         profile.children);
  setRadio("workStyle",         profile.workStyle);
  setSelect("cookingFrequency", profile.cookingFrequency);
  setSelect("hasDishwasher",    profile.hasDishwasher ? "yes" : "no");
  setRadio("cleaningPreference",profile.cleaningPreference);
  setSelect("hasWashingMachine",profile.hasWashingMachine ? "yes" : "no");
}

function handleSetupSubmit(event) {
  event.preventDefault();
  const profile = serializeForm(event.target);
  const plan    = generateFullPlan(profile, CONTENT);
  const state   = { version: 2, profile, plan };
  saveState(state);
  showScreen("weekly");
  renderWeeklyView(state, CONTENT);
}


// ── SECTION 5: Generation Engine ─────────────────────────────

function generateFullPlan(profile, content) {
  const mealPlan = generateMealPlan(profile, content);
  const days     = buildDayObjects(profile, mealPlan, content);
  const shopping = generateShoppingList(profile, mealPlan, content);
  const cleaning = generateCleaningSchedule(profile, content);
  const laundry  = generateLaundrySchedule(profile, content);

  return {
    generatedAt: new Date().toISOString().slice(0, 10),
    days,
    shopping,
    cleaning,
    laundry
  };
}

// ── 5a. Meal plan ──

function generateMealPlan(profile, content) {
  const { cookingFrequency } = profile;
  const cookDayIndices = [...(COOK_DAY_PATTERNS[cookingFrequency] || COOK_DAY_PATTERNS[4])];

  const dinners        = assignDinnerTypes(cookDayIndices, cookingFrequency);
  const mealAssignments= pickMeals(cookDayIndices, profile, content);

  // Store mealId on cook-day dinners (not resolved name)
  cookDayIndices.forEach(i => {
    const meal = mealAssignments[i];
    if (meal) {
      dinners[i].mealId = meal.id;
    }
  });

  const lunches = assignLunches(dinners);
  return { dinners, lunches, cookDayIndices, mealAssignments };
}

function assignDinnerTypes(cookDayIndices, cookingFrequency) {
  const dinners = DAYS.map(() => null);
  cookDayIndices.forEach(i => { dinners[i] = { type: "cook" }; });

  // Day after each cook day → leftovers (unless also a cook day)
  cookDayIndices.forEach(ci => {
    const next = (ci + 1) % 7;
    if (dinners[next] === null) {
      dinners[next] = { type: "leftovers", fromDayIndex: ci };
    }
  });

  const remaining = dinners.map((d, i) => d === null ? i : -1).filter(i => i >= 0);

  if (cookingFrequency <= 3 && remaining.length > 0) {
    const deliveryIdx = DELIVERY_PREFERENCE.find(d => remaining.includes(d)) ?? remaining[0];
    dinners[deliveryIdx] = { type: "delivery" };
    remaining.filter(i => i !== deliveryIdx).forEach(i => {
      dinners[i] = { type: "simple" };
    });
  } else {
    remaining.forEach(i => { dinners[i] = { type: "simple" }; });
  }

  return dinners;
}

function pickMeals(cookDayIndices, profile, content) {
  const weekendIndices = new Set([5, 6]);
  const pool           = shuffleArray(content.recipes);
  const assignments    = {};
  const usedIds        = new Set();

  cookDayIndices.forEach(dayIndex => {
    const isWeekend = weekendIndices.has(dayIndex);
    let candidate;

    if (isWeekend) {
      candidate = pool.find(m => !usedIds.has(m.id) && (m.tags.includes("weekend") || m.tags.includes("batch")))
                || pool.find(m => !usedIds.has(m.id));
    } else {
      candidate = pool.find(m => !usedIds.has(m.id));
    }

    if (!candidate) candidate = pool[dayIndex % pool.length]; // wrap-around guard
    assignments[dayIndex] = candidate;
    usedIds.add(candidate.id);
  });

  return assignments;
}

function assignLunches(dinners) {
  return DAYS.map((_, i) => {
    const yesterday = dinners[(i + 6) % 7];
    if (yesterday && yesterday.type === "cook") {
      return { type: "leftovers", fromDayIndex: (i + 6) % 7 };
    }
    return { type: "simple" };
  });
}

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── 5b. Shopping list ──

function generateShoppingList(profile, mealPlan, content) {
  const { adults, children } = profile;
  const scaleFactor = Math.max(0.5, (adults + children * 0.5) / 2);
  const stapleKeys  = new Set((content.pantryBase?.staples || []).map(s => s.item));

  const mainItems   = [];
  const refillItems = [];

  mealPlan.cookDayIndices.forEach(dayIndex => {
    const meal = mealPlan.mealAssignments[dayIndex];
    if (!meal) return;
    const trip = dayIndex <= 2 ? mainItems : refillItems;
    meal.ingredients.forEach(ing => {
      if (!stapleKeys.has(ing.item)) trip.push(scaleIngredient(ing, scaleFactor));
    });
  });

  return {
    mainTrip:   { day: DAYS[0], items: deduplicateAndSort(mainItems) },   // Monday
    refillTrip: { day: DAYS[2], items: deduplicateAndSort(refillItems) }  // Wednesday
  };
}

function scaleIngredient(ing, factor) {
  if (ing.rawQty === null || ing.rawQty === undefined) return { ...ing };
  const scaled = Math.max(1, Math.round(ing.rawQty * factor));
  // Rebuild display qty with scaled number
  const unit = ing.unit || "";
  let qty;
  const suffixUnits = ["g", "ml", "L", "г", "мл", "л"];
  if (!unit || unit === "count") {
    qty = String(scaled);
  } else if (CONTENT && CONTENT.pantryTrans && CONTENT.pantryTrans.units) {
    const unitLabel = CONTENT.pantryTrans.units[unit] || unit;
    qty = suffixUnits.includes(unitLabel) ? `${scaled}${unitLabel}` : `${scaled} ${unitLabel}`;
  } else {
    qty = `${scaled}${unit}`;
  }
  return { ...ing, qty, rawQty: scaled };
}

function deduplicateAndSort(items) {
  const map = new Map();
  items.forEach(ing => {
    const key = ing.item || ing.name.toLowerCase();
    if (map.has(key)) {
      const existing = map.get(key);
      existing._count = (existing._count || 1) + 1;
    } else {
      map.set(key, { ...ing, _count: 1 });
    }
  });

  return Array.from(map.values())
    .map(({ _count, ...ing }) => ({
      ...ing,
      displayQty: _count > 1 ? `${ing.qty} ×${_count}` : ing.qty
    }))
    .sort((a, b) => {
      const ai = CATEGORY_KEYS.indexOf(a.category ?? "other");
      const bi = CATEGORY_KEYS.indexOf(b.category ?? "other");
      const aIdx = ai === -1 ? 99 : ai;
      const bIdx = bi === -1 ? 99 : bi;
      if (aIdx !== bIdx) return aIdx - bIdx;
      return a.name.localeCompare(b.name);
    });
}

// ── 5c. Cleaning schedule (stores keys, not strings) ──

function generateCleaningSchedule(profile, content) {
  const { cleaningPreference, workStyle, hasDishwasher, adults, children } = profile;
  const def = content.cleaningDef;

  const dailyKeys = [...(def.daily[cleaningPreference] || def.daily.medium)];
  dailyKeys.push(hasDishwasher ? def.dishwasher_note : def.no_dishwasher_note);

  const deepKeys = [...(def.deep[cleaningPreference] || def.deep.medium)];
  if (adults + children >= 4) {
    deepKeys.push(...(def.large_household_extras || []));
  }

  const wsKey      = workStyle.replace("-", "_");
  const deepCleanDay = (def.deep_clean_day && def.deep_clean_day[wsKey]) || "Saturday";

  return { dailyReset: dailyKeys, deepCleanDay, deepCleanTasks: deepKeys };
}

// ── 5d. Laundry schedule (stores keys, not strings) ──

function generateLaundrySchedule(profile, content) {
  const { hasWashingMachine, adults, children, cleaningPreference } = profile;
  const def         = content.laundryDef;
  const householdSize = adults + children;

  if (!hasWashingMachine) {
    return { weekdayLoads: [], majorCycle: null, noMachineKey: def.no_machine_note };
  }

  const weekdayLoads = [...(def.weekday_loads.standard || [])].map(l => ({ ...l, tasks: [...l.tasks] }));

  if (householdSize >= (def.large_household_threshold || 4)) {
    const extra = def.weekday_loads.large_extra;
    if (extra) weekdayLoads.splice(1, 0, { ...extra, tasks: [...extra.tasks] });
  }

  const mc        = def.major_cycle;
  const majorTasks = [...mc.base_tasks];
  if (children > 0)                      majorTasks.push(mc.with_children_task);
  majorTasks.push(mc.folding_task);
  if (cleaningPreference === "thorough") majorTasks.push(mc.thorough_task);

  return {
    weekdayLoads,
    majorCycle: { day: mc.day, type: mc.type, tasks: majorTasks },
    noMachineKey: null
  };
}

// ── 5e. Assemble day objects ──

function buildDayObjects(profile, mealPlan, content) {
  const cleaning     = generateCleaningSchedule(profile, content);
  const laundry      = generateLaundrySchedule(profile, content);
  const laundryByDay = {};
  laundry.weekdayLoads.forEach(l => { laundryByDay[l.day] = l; });
  if (laundry.majorCycle) laundryByDay[laundry.majorCycle.day] = laundry.majorCycle;

  return DAYS.map((dayName, i) => ({
    name:       dayName,
    shortName:  dayName.slice(0, 3),
    dinner:     mealPlan.dinners[i],
    lunch:      mealPlan.lunches[i],
    lightReset: true,
    deepClean:  cleaning.deepCleanDay === dayName,
    laundry:    laundryByDay[dayName] || null
  }));
}


// ── SECTION 6: Rendering ─────────────────────────────────────

function showScreen(id) {
  document.querySelectorAll(".screen").forEach(s => { s.hidden = true; });
  const el = document.getElementById(`screen-${id}`);
  if (el) el.hidden = false;

  // Sync nav active state
  const navGroup = (id === "setup" || id === "weekly") ? "home" : id;
  document.querySelectorAll(".nav-btn[data-nav]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.nav === navGroup);
  });

  // Keep URL hash in sync for admin
  if (id === "admin") {
    history.replaceState(null, "", "#admin");
  } else if (window.location.hash === "#admin") {
    history.replaceState(null, "", window.location.pathname);
  }
}

function showLoading(visible) {
  const el = document.getElementById("loading-overlay");
  if (el) el.hidden = !visible;
}

// Resolve a meal ID to a display name using current content
function resolveMealName(mealId, content) {
  if (!mealId) return "";
  const found = content.recipes.find(r => r.id === mealId);
  return found ? found.name : mealId;
}

// Resolve a routine key to display string
function resolveKey(key, content) {
  if (!key) return "";
  return (content.routinesTrans && content.routinesTrans[key]) || key;
}

function renderWeeklyView(state, content) {
  const { plan } = state;

  const label = document.getElementById("week-generated-label");
  if (label) {
    const d = new Date(plan.generatedAt + "T00:00:00");
    const dateStr = d.toLocaleDateString(content.lang === "ru" ? "ru-RU" : "en-GB", {
      weekday: "long", year: "numeric", month: "long", day: "numeric"
    });
    label.textContent = `${tUI("meta.generated")} ${dateStr}`;
  }

  // Update nav button labels from UI strings
  const btnPrint  = document.getElementById("btn-print");
  const btnEdit   = document.getElementById("btn-edit-setup");
  const btnRegen  = document.getElementById("btn-regenerate");
  if (btnPrint)  btnPrint.textContent  = tUI("weekly.button.print");
  if (btnEdit)   btnEdit.textContent   = tUI("weekly.button.edit");
  if (btnRegen)  btnRegen.textContent  = tUI("weekly.button.regenerate");

  // Update section titles
  const shoppingTitle = document.querySelector("#shopping-section .section-title");
  const pantryTitle   = document.querySelector("#pantry-section .section-title");
  const pantryNote    = document.querySelector("#pantry-section .section-note");
  const choresTitle   = document.querySelector("#chores-section .section-title");
  if (shoppingTitle) shoppingTitle.textContent = tUI("weekly.section.shopping");
  if (pantryTitle)   pantryTitle.textContent   = tUI("pantry.title");
  if (pantryNote)    pantryNote.textContent     = tUI("pantry.note");
  if (choresTitle)   choresTitle.textContent   = tUI("weekly.section.chores");

  // Update shopping trip labels
  const mainDay   = document.getElementById("shopping-main-day");
  const refillDay = document.getElementById("shopping-refill-day");
  if (mainDay)   mainDay.textContent   = plan.shopping.mainTrip.day;
  if (refillDay) refillDay.textContent = plan.shopping.refillTrip.day;

  const mainTitle   = document.querySelector("#shopping-section .shopping-trip:first-child .trip-title");
  const refillTitle = document.querySelector("#shopping-section .shopping-trip:last-child .trip-title");
  if (mainTitle)   mainTitle.childNodes[0].textContent   = tUI("weekly.shopping.main_trip") + " ";
  if (refillTitle) refillTitle.childNodes[0].textContent = tUI("weekly.shopping.refill_trip") + " ";

  renderDayCards(plan.days, content);
  renderShoppingList(plan.shopping, content);
  renderCleaningSection(plan.cleaning, content);
  renderLaundrySection(plan.laundry, content);
}

// ── Day cards ──

function renderDayCards(days, content) {
  const grid = document.getElementById("weekly-grid");
  if (!grid) return;
  grid.innerHTML = "";
  days.forEach(day => grid.appendChild(buildDayCard(day, content)));
}

function buildDayCard(day, content) {
  const card = document.createElement("article");
  card.className = "day-card";
  card.setAttribute("role", "listitem");
  if (day.deepClean) card.classList.add("day-card--deep-clean-day");

  const header = document.createElement("div");
  header.className = "day-card__header";
  header.innerHTML = `
    <h3 class="day-name">${escapeHtml(day.name)}</h3>
    ${day.deepClean ? `<span class="day-tag">${escapeHtml(tUI("weekly.badge.deep_clean"))}</span>` : ""}
  `;

  const meals = document.createElement("div");
  meals.className = "meal-rows";

  // Breakfast
  const bfNote = tUI("weekly.meal.breakfast.note");
  meals.appendChild(buildMealRow(tUI("weekly.meal.breakfast"), { type: "simple" }, bfNote, content));

  // Lunch
  const lunchNote = day.lunch?.type === "leftovers"
    ? `${tUI("weekly.meal.dinner.simple").replace("Quick meal —", "").trim()} ← ${DAYS[day.lunch.fromDayIndex]}`
    : tUI("weekly.meal.lunch.simple");
  meals.appendChild(buildMealRow(tUI("weekly.meal.lunch"), day.lunch, lunchNote, content));

  // Dinner
  let dinnerText = "";
  if (day.dinner?.type === "cook" && day.dinner?.mealId) {
    dinnerText = resolveMealName(day.dinner.mealId, content);
  } else if (day.dinner?.type === "leftovers") {
    const fromName = day.dinner.fromDayIndex !== undefined
      ? resolveMealName(
          // find the mealId on that cook day by walking the days array — we use fromDayIndex
          content.recipes[0]?.id, // fallback, will be overwritten below
          content
        )
      : "";
    dinnerText = tUI("weekly.meal.dinner.simple"); // will fix below
  } else if (day.dinner?.type === "delivery") {
    dinnerText = tUI("weekly.meal.dinner.delivery");
  } else {
    dinnerText = tUI("weekly.meal.dinner.simple");
  }
  // Fix leftovers: just label it plainly
  if (day.dinner?.type === "leftovers") {
    dinnerText = day.dinner.fromDayIndex !== undefined
      ? `↩ ${DAYS[day.dinner.fromDayIndex]}`
      : tUI("weekly.meal.dinner.simple");
  }

  meals.appendChild(buildMealRow(tUI("weekly.meal.dinner"), day.dinner, dinnerText, content));

  const badges = buildChoreBadges(day, content);
  card.append(header, meals, badges);
  return card;
}

function buildMealRow(label, data, overrideText, content) {
  const row = document.createElement("div");
  row.className = "meal-row";
  const type = data?.type || "";
  const text = overrideText || "";
  const typeClass = type ? `meal-type--${type}` : "";
  row.innerHTML = `
    <span class="meal-label">${escapeHtml(label)}</span>
    <span class="meal-value ${typeClass}">${escapeHtml(text)}</span>
  `;
  return row;
}

function buildChoreBadges(day, content) {
  const div = document.createElement("div");
  div.className = "chore-badges";
  div.appendChild(makeBadge(tUI("weekly.badge.reset"), "badge--reset"));
  if (day.deepClean) {
    div.appendChild(makeBadge(tUI("weekly.badge.deep_clean"), "badge--deep-clean"));
  }
  if (day.laundry) {
    const isMajor = day.laundry.type === "major_cycle";
    div.appendChild(makeBadge(
      tUI(isMajor ? "weekly.badge.major_laundry" : "weekly.badge.laundry"),
      isMajor ? "badge--major-laundry" : "badge--laundry"
    ));
  }
  return div;
}

function makeBadge(text, className) {
  const span = document.createElement("span");
  span.className = `badge ${className}`;
  span.textContent = text;
  return span;
}

// ── Shopping list ──

function renderShoppingList(shopping, content) {
  renderShoppingTrip("shopping-main-list",   shopping.mainTrip.items,   content);
  renderShoppingTrip("shopping-refill-list", shopping.refillTrip.items, content);
}

function renderShoppingTrip(listId, items, content) {
  const ul = document.getElementById(listId);
  if (!ul) return;
  ul.innerHTML = "";

  const grouped = groupByCategory(items);

  CATEGORY_KEYS.forEach(catKey => {
    const catItems = grouped[catKey];
    if (!catItems || !catItems.length) return;

    const catLabel = (content.pantryTrans.categories && content.pantryTrans.categories[catKey]) || catKey;

    const li = document.createElement("li");
    li.className = "shopping-category";

    const catName = document.createElement("div");
    catName.className = "shopping-category-name";
    catName.textContent = catLabel;
    li.appendChild(catName);

    const subUl = document.createElement("ul");
    catItems.forEach(item => {
      const sub = document.createElement("li");
      sub.className = "checklist-item";
      const safeId = `item-${listId}-${(item.item || item.name).replace(/[^a-zA-Z0-9]/g, "-")}`;
      sub.innerHTML = `
        <input type="checkbox" id="${safeId}">
        <label for="${safeId}">
          <span>${escapeHtml(item.name)}</span>
          <span class="item-qty">${escapeHtml(item.displayQty || item.qty || "")}</span>
        </label>
      `;
      subUl.appendChild(sub);
    });
    li.appendChild(subUl);
    ul.appendChild(li);
  });
}

// ── Pantry reference ──

function renderPantryScreen(content) {
  const title = document.getElementById("pantry-screen-title");
  const note  = document.getElementById("pantry-screen-note");
  if (title) title.textContent = tUI("pantry.title");
  if (note)  note.textContent  = tUI("pantry.note");

  const container = document.getElementById("pantry-ref-grid");
  if (!container) return;
  container.innerHTML = "";

  const grouped = groupByCategory(content.staples);

  CATEGORY_KEYS.forEach(catKey => {
    const items = grouped[catKey];
    if (!items || !items.length) return;

    const catLabel = (content.pantryTrans.categories && content.pantryTrans.categories[catKey]) || catKey;

    const col = document.createElement("div");
    col.className = "pantry-ref-col";

    const h4 = document.createElement("h4");
    h4.className = "pantry-ref-cat";
    h4.textContent = catLabel;
    col.appendChild(h4);

    items.forEach(item => {
      const row = document.createElement("div");
      row.className = "pantry-ref-item";
      row.innerHTML = `<span class="pantry-ref-name">${escapeHtml(item.name)}</span><span class="pantry-ref-qty">${escapeHtml(item.qty || "")}</span>`;
      col.appendChild(row);
    });

    container.appendChild(col);
  });
}

function groupByCategory(items) {
  const grouped = {};
  items.forEach(item => {
    const cat = item.category || "other";
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(item);
  });
  return grouped;
}

// ── Cleaning section ──

function renderCleaningSection(cleaning, content) {
  const container = document.getElementById("cleaning-section");
  if (!container) return;
  container.innerHTML = "";

  const dailyTexts = cleaning.dailyReset.map(key => resolveKey(key, content));
  const deepTexts  = cleaning.deepCleanTasks.map(key => resolveKey(key, content));

  container.appendChild(buildChoreCard(
    tUI("cleaning.daily.title"),
    tUI("cleaning.daily.subtitle"),
    dailyTexts
  ));

  container.appendChild(buildChoreCard(
    `${tUI("cleaning.deep.title_prefix")} ${cleaning.deepCleanDay}`,
    tUI("cleaning.deep.subtitle"),
    deepTexts
  ));
}

// ── Laundry section ──

function renderLaundrySection(laundry, content) {
  const container = document.getElementById("laundry-section");
  if (!container) return;
  container.innerHTML = "";

  if (!laundry.weekdayLoads.length && !laundry.majorCycle) {
    const card = document.createElement("div");
    card.className = "chore-card";
    card.innerHTML = `
      <h3 class="chore-card__title">${escapeHtml(tUI("laundry.title"))}</h3>
      <p class="no-laundry-note">${escapeHtml(resolveKey(laundry.noMachineKey, content))}</p>
    `;
    container.appendChild(card);
    return;
  }

  const card = document.createElement("div");
  card.className = "chore-card";

  const title = document.createElement("h3");
  title.className = "chore-card__title";
  title.textContent = tUI("laundry.title");
  card.appendChild(title);

  const list = document.createElement("div");
  list.className = "chore-list";

  if (laundry.weekdayLoads.length) {
    const divider = document.createElement("div");
    divider.className = "chore-section-divider";
    divider.textContent = tUI("laundry.weekday_section");
    list.appendChild(divider);

    laundry.weekdayLoads.forEach(load => {
      load.tasks.forEach((taskKey, idx) => {
        const item = document.createElement("div");
        item.className = "chore-item";
        const text = resolveKey(taskKey, content);
        item.innerHTML = idx === 0
          ? `<strong>${escapeHtml(load.day)}:</strong>&nbsp;${escapeHtml(text)}`
          : escapeHtml(text);
        list.appendChild(item);
      });
    });
  }

  if (laundry.majorCycle) {
    const divider = document.createElement("div");
    divider.className = "chore-section-divider";
    divider.textContent = `${laundry.majorCycle.day} — ${tUI("laundry.major_section_prefix")}`;
    list.appendChild(divider);

    laundry.majorCycle.tasks.forEach(taskKey => {
      const item = document.createElement("div");
      item.className = "chore-item";
      item.textContent = resolveKey(taskKey, content);
      list.appendChild(item);
    });
  }

  card.appendChild(list);
  container.appendChild(card);
}

function buildChoreCard(title, subtitle, tasks) {
  const card = document.createElement("div");
  card.className = "chore-card";
  const h3 = document.createElement("h3");
  h3.className = "chore-card__title";
  h3.textContent = title;
  const sub = document.createElement("p");
  sub.className = "chore-card__subtitle";
  sub.textContent = subtitle;
  const list = document.createElement("div");
  list.className = "chore-list";
  tasks.forEach(task => {
    const item = document.createElement("div");
    item.className = "chore-item";
    item.textContent = task;
    list.appendChild(item);
  });
  card.append(h3, sub, list);
  return card;
}


// ── SECTION 7: Print Layer ────────────────────────────────────

function buildPrintLayer(state, content) {
  const { plan, profile } = state;
  const d = new Date(plan.generatedAt + "T00:00:00");
  const dateStr = d.toLocaleDateString(content.lang === "ru" ? "ru-RU" : "en-GB", {
    day: "numeric", month: "long", year: "numeric"
  });

  buildPrintPage1(plan, dateStr, content);
  buildPrintPage2(plan, dateStr, profile, content);
  buildPrintPage3(plan, dateStr, content);
  buildPrintPage4(dateStr, content);
}

function printPageHeader(title, meta) {
  return `<div class="print-page-header">
    <span class="print-page-title">${escapeHtml(title)}</span>
    <span class="print-page-meta">${escapeHtml(meta)}</span>
  </div>`;
}

function buildPrintPage1(plan, dateStr, content) {
  const page = document.getElementById("print-page-1");
  if (!page) return;
  page.innerHTML = `
    ${printPageHeader(tUI("weekly.title"), `${tUI("meta.generated")} ${dateStr}`)}
    <div class="print-week-grid">
      ${plan.days.map(day => buildPrintDayBlock(day, content)).join("")}
    </div>
  `;
}

function buildPrintDayBlock(day, content) {
  const dinnerType  = day.dinner?.type || "simple";
  const dinnerClass = `print-meal-value--${dinnerType}`;
  let dinnerText    = "";

  if (dinnerType === "cook" && day.dinner?.mealId) {
    dinnerText = resolveMealName(day.dinner.mealId, content);
  } else if (dinnerType === "leftovers" && day.dinner?.fromDayIndex !== undefined) {
    dinnerText = `↩ ${DAYS[day.dinner.fromDayIndex]}`;
  } else if (dinnerType === "delivery") {
    dinnerText = tUI("weekly.meal.dinner.delivery");
  } else {
    dinnerText = tUI("weekly.meal.dinner.simple");
  }

  const lunchText = day.lunch?.type === "leftovers" && day.lunch?.fromDayIndex !== undefined
    ? `↩ ${DAYS[day.lunch.fromDayIndex]}`
    : tUI("weekly.meal.lunch.simple");

  const badges = [];
  if (day.deepClean) badges.push(`<span class="print-badge print-badge--deep-clean">${escapeHtml(tUI("weekly.badge.deep_clean"))}</span>`);
  if (day.laundry)   badges.push(`<span class="print-badge print-badge--laundry">${escapeHtml(day.laundry.type === "major_cycle" ? tUI("weekly.badge.major_laundry") : tUI("weekly.badge.laundry"))}</span>`);
  badges.push(`<span class="print-badge">${escapeHtml(tUI("weekly.badge.reset"))}</span>`);

  return `<div class="print-day-block${day.deepClean ? " print-day-block--deep-clean" : ""}">
    <div class="print-day-name">${escapeHtml(day.name)}</div>
    <div class="print-meal-row">
      <span class="print-meal-label">${escapeHtml(tUI("weekly.meal.breakfast"))}</span>
      <span class="print-meal-value">${escapeHtml(tUI("weekly.meal.breakfast.note").split(",")[0])}</span>
    </div>
    <div class="print-meal-row">
      <span class="print-meal-label">${escapeHtml(tUI("weekly.meal.lunch"))}</span>
      <span class="print-meal-value">${escapeHtml(lunchText)}</span>
    </div>
    <div class="print-meal-row">
      <span class="print-meal-label">${escapeHtml(tUI("weekly.meal.dinner"))}</span>
      <span class="print-meal-value ${dinnerClass}">${escapeHtml(dinnerText)}</span>
    </div>
    <div class="print-day-badges">${badges.join("")}</div>
  </div>`;
}

function buildPrintPage2(plan, dateStr, profile, content) {
  const page = document.getElementById("print-page-2");
  if (!page) return;
  const { mainTrip, refillTrip } = plan.shopping;
  const householdNote = `${profile.adults + profile.children} people`;

  page.innerHTML = `
    ${printPageHeader(tUI("weekly.section.shopping"), `${tUI("meta.generated")} ${dateStr} · ${householdNote}`)}
    <div class="print-shopping-grid">
      <div>
        <div class="print-trip-title">${escapeHtml(tUI("weekly.shopping.main_trip"))} <span class="print-trip-day-label">${escapeHtml(mainTrip.day)}</span></div>
        ${buildPrintShoppingItems(mainTrip.items, content)}
      </div>
      <div>
        <div class="print-trip-title">${escapeHtml(tUI("weekly.shopping.refill_trip"))} <span class="print-trip-day-label">${escapeHtml(refillTrip.day)}</span></div>
        ${buildPrintShoppingItems(refillTrip.items, content)}
      </div>
    </div>
  `;
}

function buildPrintShoppingItems(items, content) {
  const grouped = groupByCategory(items);
  return CATEGORY_KEYS
    .filter(cat => grouped[cat] && grouped[cat].length > 0)
    .map(cat => {
      const catLabel = (content.pantryTrans.categories && content.pantryTrans.categories[cat]) || cat;
      const rows = grouped[cat].map(item => `
        <div class="print-shop-item">
          ${escapeHtml(item.name)}
          <span class="print-shop-qty">${escapeHtml(item.displayQty || item.qty || "")}</span>
        </div>
      `).join("");
      return `<div class="print-category-name">${escapeHtml(catLabel)}</div>${rows}`;
    })
    .join("");
}

function buildPrintPage3(plan, dateStr, content) {
  const page = document.getElementById("print-page-3");
  if (!page) return;

  const { cleaning, laundry } = plan;
  const dailyTexts = cleaning.dailyReset.map(k => resolveKey(k, content));
  const deepTexts  = cleaning.deepCleanTasks.map(k => resolveKey(k, content));
  const laundryHtml = buildPrintLaundryHtml(laundry, content);

  page.innerHTML = `
    ${printPageHeader(tUI("weekly.section.chores"), `${tUI("meta.generated")} ${dateStr}`)}
    <div class="print-chores-grid">
      <div>
        <div class="print-chore-section-title">${escapeHtml(tUI("cleaning.daily.title").split(" ").slice(0, 1).join(" "))} &amp; ${escapeHtml(tUI("cleaning.deep.title_prefix").replace("—","").trim())}</div>
        <div class="print-chore-sub">${escapeHtml(tUI("cleaning.daily.title"))}</div>
        ${dailyTexts.map(t => `<div class="print-chore-item">${escapeHtml(t)}</div>`).join("")}
        <div class="print-chore-sub">${escapeHtml(tUI("cleaning.deep.title_prefix"))} ${escapeHtml(cleaning.deepCleanDay)}</div>
        ${deepTexts.map(t => `<div class="print-chore-item">${escapeHtml(t)}</div>`).join("")}
      </div>
      <div>
        <div class="print-chore-section-title">${escapeHtml(tUI("laundry.title"))}</div>
        ${laundryHtml}
      </div>
    </div>
  `;
}

function buildPrintLaundryHtml(laundry, content) {
  if (!laundry.weekdayLoads.length && !laundry.majorCycle) {
    const note = resolveKey(laundry.noMachineKey, content);
    return `<p style="font-size:8pt;color:#9B8A78;font-style:italic;">${escapeHtml(note)}</p>`;
  }

  let html = "";

  if (laundry.weekdayLoads.length) {
    html += `<div class="print-chore-sub">${escapeHtml(tUI("laundry.weekday_section"))}</div>`;
    laundry.weekdayLoads.forEach(load => {
      load.tasks.forEach((taskKey, idx) => {
        const text = resolveKey(taskKey, content);
        html += `<div class="print-chore-item">${idx === 0 ? `<strong>${escapeHtml(load.day)}:</strong> ` : ""}${escapeHtml(text)}</div>`;
      });
    });
  }

  if (laundry.majorCycle) {
    html += `<div class="print-chore-sub">${escapeHtml(laundry.majorCycle.day)} — ${escapeHtml(tUI("laundry.major_section_prefix"))}</div>`;
    laundry.majorCycle.tasks.forEach(taskKey => {
      html += `<div class="print-chore-item">${escapeHtml(resolveKey(taskKey, content))}</div>`;
    });
  }

  return html;
}

function buildPrintPage4(dateStr, content) {
  const page = document.getElementById("print-page-4");
  if (!page) return;

  const grouped = groupByCategory(content.staples);
  const colsHtml = CATEGORY_KEYS
    .filter(cat => grouped[cat] && grouped[cat].length > 0)
    .map(cat => {
      const catLabel = (content.pantryTrans.categories && content.pantryTrans.categories[cat]) || cat;
      const rows = grouped[cat].map(item => `
        <div class="print-pantry-item">
          <span>${escapeHtml(item.name)}</span>
          <span class="print-pantry-qty">${escapeHtml(item.qty || "")}</span>
        </div>`).join("");
      return `<div class="print-pantry-col">
        <div class="print-pantry-cat">${escapeHtml(catLabel)}</div>
        ${rows}
      </div>`;
    }).join("");

  page.innerHTML = `
    ${printPageHeader(tUI("pantry.title"), `${tUI("meta.generated")} ${dateStr}`)}
    <p class="print-pantry-note">${escapeHtml(tUI("pantry.note"))}</p>
    <div class="print-pantry-grid">${colsHtml}</div>
  `;
}

function handlePrint() {
  const state = loadState();
  if (!state?.plan || !CONTENT) return;
  buildPrintLayer(state, CONTENT);
  window.print();
}


// ── SECTION 8: Bootstrap & Event Wiring ──────────────────────

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applyUIStrings() {
  // Apply UI strings to the static HTML elements
  const ui = CONTENT.ui;
  const setText = (id, key) => {
    const el = document.getElementById(id);
    if (el && ui[key]) el.textContent = ui[key];
  };
  const setTitle = (selector, key) => {
    const el = document.querySelector(selector);
    if (el && ui[key]) el.textContent = ui[key];
  };

  // App header
  setText("app-title-el", "app.title");
  setText("app-tagline-el", "app.tagline");

  // Setup form section headers
  const legends = document.querySelectorAll(".form-group legend[data-ui]");
  legends.forEach(el => {
    const key = el.getAttribute("data-ui");
    if (ui[key]) el.textContent = ui[key];
  });

  // Generate button
  const genBtn = document.querySelector("#setup-form button[type='submit']");
  if (genBtn && ui["setup.button.generate"]) genBtn.textContent = ui["setup.button.generate"];

  // Weekly screen title
  const weeklyTitle = document.querySelector("#screen-weekly .app-title-small");
  if (weeklyTitle && ui["weekly.title"]) weeklyTitle.textContent = ui["weekly.title"];
}

async function handleLangChange(lang) {
  saveLang(lang);
  showLoading(true);
  try {
    CONTENT = await loadContent(lang);
    mergeCustomRecipes();
    applyUIStrings();
    const state = loadState();
    if (hasProfile(state) && hasPlan(state)) {
      renderWeeklyView(state, CONTENT);
    }
    // Re-render bank/pantry if currently visible
    if (!document.getElementById("screen-bank")?.hidden)   renderBankPage(CONTENT);
    if (!document.getElementById("screen-pantry")?.hidden) renderPantryScreen(CONTENT);
  } finally {
    showLoading(false);
  }
}

async function init() {
  const lang = loadLang();

  showLoading(true);
  try {
    CONTENT = await loadContent(lang);
  } catch (err) {
    console.error("Failed to load content:", err);
    showLoading(false);
    document.getElementById("loading-overlay").innerHTML =
      `<div class="loading-error">Could not load app content.<br>Please use a local server (e.g. VS Code Live Server) instead of opening the file directly.</div>`;
    return;
  }
  showLoading(false);

  // Merge custom recipes into CONTENT.recipes
  mergeCustomRecipes();
  applyUIStrings();

  // Language selector (nav)
  const langSel = document.getElementById("lang-select");
  if (langSel) {
    langSel.value = lang;
    langSel.addEventListener("change", e => handleLangChange(e.target.value));
  }

  // Nav buttons
  document.querySelectorAll(".nav-btn[data-nav]").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.nav;
      if (target === "home") {
        const s = loadState();
        if (hasProfile(s) && hasPlan(s)) {
          showScreen("weekly");
        } else {
          showScreen("setup");
        }
      } else if (target === "bank") {
        showScreen("bank");
        renderBankPage(CONTENT);
      } else if (target === "pantry") {
        showScreen("pantry");
        renderPantryScreen(CONTENT);
      }
    });
  });

  // Setup form
  const form = document.getElementById("setup-form");
  if (form) form.addEventListener("submit", handleSetupSubmit);

  // Print button
  const btnPrint = document.getElementById("btn-print");
  if (btnPrint) btnPrint.addEventListener("click", handlePrint);

  // Edit setup
  const btnEdit = document.getElementById("btn-edit-setup");
  if (btnEdit) {
    btnEdit.addEventListener("click", () => {
      const s = loadState();
      if (s?.profile) populateFormFromProfile(document.getElementById("setup-form"), s.profile);
      showScreen("setup");
    });
  }

  // Regenerate
  const btnRegen = document.getElementById("btn-regenerate");
  if (btnRegen) {
    btnRegen.addEventListener("click", () => {
      const s = loadState();
      if (!s?.profile) return;
      const plan     = generateFullPlan(s.profile, CONTENT);
      const newState = { ...s, plan };
      saveState(newState);
      renderWeeklyView(newState, CONTENT);
    });
  }

  // Admin: Add ingredient button
  const btnAddIng = document.getElementById("btn-add-ingredient");
  if (btnAddIng) btnAddIng.addEventListener("click", () => addIngredientRow());

  // Admin: recipe form
  const adminForm = document.getElementById("admin-recipe-form");
  if (adminForm) adminForm.addEventListener("submit", handleAdminFormSubmit);

  // Admin: export buttons
  document.getElementById("btn-export-base")?.addEventListener("click", exportRecipesBase);
  document.getElementById("btn-export-en")?.addEventListener("click",   () => exportRecipesTrans("en"));
  document.getElementById("btn-export-ru")?.addEventListener("click",   () => exportRecipesTrans("ru"));

  // Route: check for #admin hash first
  if (window.location.hash === "#admin") {
    showScreen("admin");
    renderAdminPage();
  } else {
    const state = loadState();
    if (hasProfile(state) && hasPlan(state)) {
      showScreen("weekly");
      renderWeeklyView(state, CONTENT);
    } else {
      showScreen("setup");
    }
  }
}

// ── SECTION 9: Custom Recipe Storage ─────────────────────────

function loadCustomRecipes() {
  try {
    const raw = localStorage.getItem(ADMIN_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCustomRecipes(list) {
  try { localStorage.setItem(ADMIN_KEY, JSON.stringify(list)); } catch { /* noop */ }
}

function deleteCustomRecipe(id) {
  const list = loadCustomRecipes().filter(r => r.base.id !== id);
  saveCustomRecipes(list);
}

// Resolve a stored custom recipe object into the same shape as buildMealLibrary output
function resolveCustomRecipe(custom, pantryBase, pantryTrans) {
  const { base, translations } = custom;
  const lang = CONTENT ? CONTENT.lang : DEFAULT_LANG;
  const trans = translations[lang] || translations[DEFAULT_LANG] || {};
  return {
    id:          base.id,
    name:        trans.name || base.id,
    tags:        base.tags || [],
    time:        base.time,
    difficulty:  base.difficulty,
    isCustom:    true,
    ingredients: (base.ingredients || []).map(ing =>
      resolveIngredient(ing, pantryBase, pantryTrans)
    )
  };
}

// Merge custom recipes into CONTENT.recipes (remove stale, re-resolve fresh)
function mergeCustomRecipes() {
  if (!CONTENT) return;
  const customs = loadCustomRecipes();
  // Remove any previously merged custom entries
  CONTENT.recipes = CONTENT.recipes.filter(r => !r.isCustom);
  // Append freshly resolved custom recipes
  const resolved = customs.map(c =>
    resolveCustomRecipe(c, CONTENT.pantryBase, CONTENT.pantryTrans)
  );
  CONTENT.recipes = CONTENT.recipes.concat(resolved);
}


// ── SECTION 10: Bank Page ─────────────────────────────────────

function renderBankPage(content) {
  const grid = document.getElementById("bank-grid");
  if (!grid) return;

  // Determine active filter
  const activeChip = document.querySelector(".filter-chip.active");
  const activeFilter = activeChip ? activeChip.dataset.filter : "all";

  // Wire filter chips (idempotent — replace listeners by replacing chips clone)
  const filtersEl = document.getElementById("bank-filters");
  if (filtersEl && !filtersEl.dataset.wired) {
    filtersEl.dataset.wired = "1";
    filtersEl.addEventListener("click", e => {
      const chip = e.target.closest(".filter-chip");
      if (!chip) return;
      filtersEl.querySelectorAll(".filter-chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      renderBankPage(CONTENT);
    });
  }

  const recipes = content.recipes || [];
  const filtered = activeFilter === "all"
    ? recipes
    : recipes.filter(r => r.tags && r.tags.includes(activeFilter));

  if (filtered.length === 0) {
    grid.innerHTML = `<p class="bank-empty">No recipes found.</p>`;
    return;
  }

  grid.innerHTML = filtered.map(r => buildBankCard(r, content)).join("");

  // Expand / collapse ingredient lists
  grid.querySelectorAll(".bank-card__toggle").forEach(btn => {
    btn.addEventListener("click", () => {
      const card = btn.closest(".bank-card");
      const open = card.classList.toggle("is-open");
      btn.textContent = open ? "▲ hide" : `▼ ${btn.dataset.count} ing.`;
    });
  });
}

function buildBankCard(recipe, content) {
  const tagHtml = (recipe.tags || [])
    .map(t => `<span class="badge badge--tag">${t.replace("_", " ")}</span>`)
    .join("");
  const customBadge = recipe.isCustom ? `<span class="badge badge--custom">custom</span>` : "";
  const count = (recipe.ingredients || []).length;

  const ingHtml = (recipe.ingredients || []).map(ing => {
    return `<li class="ing-item"><span class="ing-name">${ing.name}</span><span class="ing-qty">${ing.qty}</span></li>`;
  }).join("");

  return `
    <div class="bank-card">
      <div class="bank-card__header">
        <div class="bank-card__meta">
          <span class="bank-card__name">${recipe.name}</span>
          <span class="bank-card__time">${recipe.time ? recipe.time + " min" : ""}</span>
        </div>
        <div class="bank-card__badges">${tagHtml}${customBadge}</div>
      </div>
      <button class="bank-card__toggle" data-count="${count}">▼ ${count} ing.</button>
      <ul class="bank-card__ingredients ing-list">${ingHtml}</ul>
    </div>`;
}


// ── SECTION 11: Admin Page ────────────────────────────────────

const UNIT_OPTIONS = [
  "g", "ml", "can", "count", "clove", "tbsp", "bunch", "tube", "litre", "loaf", "pack", "jar", "stalk", "thumb", "to_taste"
];

function renderAdminPage() {
  // Populate pantry items datalist
  const datalist = document.getElementById("pantry-items-datalist");
  if (datalist && CONTENT && CONTENT.pantryBase && CONTENT.pantryBase.item_categories) {
    datalist.innerHTML = Object.keys(CONTENT.pantryBase.item_categories)
      .map(k => `<option value="${k}">`)
      .join("");
  }

  // Start with one empty ingredient row if none exist
  const ingList = document.getElementById("admin-ingredients-list");
  if (ingList && ingList.children.length === 0) {
    addIngredientRow();
  }

  renderAdminCustomList();
}

function addIngredientRow(item = "", qty = "", unit = "count") {
  const container = document.getElementById("admin-ingredients-list");
  if (!container) return;

  const unitOpts = UNIT_OPTIONS.map(u =>
    `<option value="${u}"${u === unit ? " selected" : ""}>${u}</option>`
  ).join("");

  const row = document.createElement("div");
  row.className = "ingredient-row";
  row.innerHTML = `
    <input type="text" class="ing-item-input" list="pantry-items-datalist" value="${item}" placeholder="item key">
    <input type="number" class="ing-qty-input" value="${qty}" min="0" step="0.1" placeholder="qty">
    <select class="ing-unit-select">${unitOpts}</select>
    <button type="button" class="btn-remove-ing" aria-label="Remove">×</button>`;

  row.querySelector(".btn-remove-ing").addEventListener("click", () => row.remove());
  container.appendChild(row);
}

function getIngredientsFromForm() {
  return Array.from(document.querySelectorAll("#admin-ingredients-list .ingredient-row"))
    .map(row => ({
      item: row.querySelector(".ing-item-input").value.trim(),
      qty:  parseFloat(row.querySelector(".ing-qty-input").value) || null,
      unit: row.querySelector(".ing-unit-select").value
    }))
    .filter(ing => ing.item);
}

function handleAdminFormSubmit(e) {
  e.preventDefault();

  const nameEn = document.getElementById("admin-name-en").value.trim();
  if (!nameEn) { showAdminMessage("Recipe name (EN) is required."); return; }

  const id = nameEn.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g, "_");

  // Check for duplicate
  const existing = loadCustomRecipes();
  if (existing.some(r => r.base.id === id) ||
      (CONTENT && CONTENT.recipesBase && CONTENT.recipesBase[id])) {
    showAdminMessage(`A recipe with ID "${id}" already exists.`);
    return;
  }

  const tags    = Array.from(document.querySelectorAll('#admin-recipe-form input[name="tags"]:checked')).map(el => el.value);
  const regions = Array.from(document.querySelectorAll('#admin-recipe-form input[name="regions"]:checked')).map(el => el.value);

  const base = {
    id,
    ingredients: getIngredientsFromForm(),
    tags,
    time:        parseInt(document.getElementById("admin-time").value, 10) || null,
    difficulty:  document.getElementById("admin-difficulty").value,
    regions:     regions.length ? regions : ["global"]
  };

  const translations = {
    en: {
      name:        nameEn,
      description: document.getElementById("admin-desc-en").value.trim()
    }
  };
  const nameRu = document.getElementById("admin-name-ru").value.trim();
  if (nameRu) {
    translations.ru = {
      name:        nameRu,
      description: document.getElementById("admin-desc-ru").value.trim()
    };
  }

  const updated = [...existing, { base, translations }];
  saveCustomRecipes(updated);
  mergeCustomRecipes();

  // Reset form
  e.target.reset();
  document.getElementById("admin-ingredients-list").innerHTML = "";
  addIngredientRow();

  showAdminMessage(`Recipe "${nameEn}" saved.`);
  renderAdminCustomList();
}

function renderAdminCustomList() {
  const section = document.getElementById("admin-custom-section");
  const listEl  = document.getElementById("admin-custom-list");
  if (!section || !listEl) return;

  const customs = loadCustomRecipes();
  section.hidden = customs.length === 0;
  if (customs.length === 0) return;

  listEl.innerHTML = customs.map(r => {
    const name = (r.translations.en && r.translations.en.name) || r.base.id;
    return `
      <div class="admin-custom-row">
        <span class="admin-custom-name">${name}</span>
        <button class="btn btn-ghost btn-sm btn-delete-custom" data-id="${r.base.id}">Delete</button>
      </div>`;
  }).join("");

  listEl.querySelectorAll(".btn-delete-custom").forEach(btn => {
    btn.addEventListener("click", () => {
      deleteCustomRecipe(btn.dataset.id);
      mergeCustomRecipes();
      renderAdminCustomList();
    });
  });
}

function showAdminMessage(text) {
  let msg = document.getElementById("admin-message");
  if (!msg) {
    msg = document.createElement("p");
    msg.id = "admin-message";
    msg.className = "admin-message";
    const form = document.getElementById("admin-recipe-form");
    if (form) form.insertAdjacentElement("afterend", msg);
  }
  msg.textContent = text;
  msg.style.display = "block";
  clearTimeout(msg._timer);
  msg._timer = setTimeout(() => { msg.style.display = "none"; }, 4000);
}


// ── SECTION 12: Export ────────────────────────────────────────

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportRecipesBase() {
  if (!CONTENT || !CONTENT.recipesBase) return;
  const customs = loadCustomRecipes();
  const merged  = { ...CONTENT.recipesBase };
  customs.forEach(c => { merged[c.base.id] = c.base; });
  downloadJson(merged, "base.json");
}

function exportRecipesTrans(lang) {
  if (!CONTENT || !CONTENT.recipesTrans) return;
  const customs = loadCustomRecipes();
  const merged  = { ...CONTENT.recipesTrans };
  customs.forEach(c => {
    const t = c.translations[lang] || c.translations[DEFAULT_LANG] || {};
    if (t.name) merged[c.base.id] = t;
  });
  downloadJson(merged, `${lang}.json`);
}


document.addEventListener("DOMContentLoaded", init);
