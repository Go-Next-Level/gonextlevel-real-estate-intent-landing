type Price = {
  id: string;
  first: number;
  regular: number;
  renewal: number;
  endsAt: string | null;
};

const cards = [...document.querySelectorAll<HTMLElement>("[data-plan]")];
const status = document.querySelector<HTMLElement>("#signup-status");
const signup = document.querySelector<HTMLAnchorElement>("#signup-link");
const yearEnd = [...document.querySelectorAll<HTMLElement>("[data-year-end]")];
const regular = [...document.querySelectorAll<HTMLElement>("[data-regular]")];
const expires = Date.parse("2027-01-01T05:00:00Z");
const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});

const targets = cards.map((card) => ({
  id: card.dataset.plan,
  price: card.querySelector<HTMLElement>("[data-price]")!,
  period: card.querySelector<HTMLElement>("[data-period]")!,
  note: card.querySelector<HTMLElement>("[data-offer-note]")!,
  baseline: card.querySelector<HTMLElement>("[data-price]")!.textContent,
}));

function money(cents: number) {
  return "$" + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
}

function isValid(price: Price | undefined): price is Price {
  return !!price &&
    [price.first, price.regular, price.renewal].every((value) => Number.isSafeInteger(value) && value > 0) &&
    price.first <= price.renewal &&
    price.renewal <= price.regular &&
    (price.endsAt === null || (typeof price.endsAt === "string" && Date.parse(price.endsAt) > Date.now()));
}

function isYearEndOffer(prices: Price[]) {
  const local = prices.find((price) => price.id === "local5");
  const multi = prices.find((price) => price.id === "local10");
  const nationwide = prices.find((price) => price.id === "nationwide");
  return Date.now() < expires &&
    local?.first === 700 && local.renewal === 700 &&
    multi?.first === 700 && multi.renewal === 700 && multi.regular === 2700 && Date.parse(multi.endsAt ?? "") === expires &&
    nationwide?.first === 2700 && nationwide.renewal === 2700 && nationwide.regular === 4700 &&
    Date.parse(nationwide.endsAt ?? "") === expires;
}

function showYearEnd(show: boolean) {
  yearEnd.forEach((node) => { node.hidden = !show; });
  regular.forEach((node) => { node.hidden = show; });
}

function offerNote(price: Price) {
  if (price.first >= price.regular) return "";
  const rate = price.first === price.renewal
    ? "Normally " + money(price.regular) + "/month. Keep this rate while subscribed."
    : "Renews at " + money(price.renewal) + "/month.";
  return price.endsAt ? rate + " Sign up before " + dateFormat.format(new Date(price.endsAt)) + " ET." : rate;
}

let reading = false;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

async function refresh() {
  if (reading || !status || !signup) return;
  reading = true;
  try {
    const response = await fetch("https://app.realestateintent.com/api/public/plan-prices", {
      credentials: "omit",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Pricing unavailable");
    const data = await response.json();
    if (data.currency !== "USD" || typeof data.signupOpen !== "boolean" || !Array.isArray(data.plans)) {
      throw new Error("Unexpected pricing response");
    }
    const prices: (Price | undefined)[] = targets.map((target) =>
      data.plans.find((price: Price) => price?.id === target.id),
    );
    if (!prices.every(isValid)) throw new Error("Current prices could not be verified");

    targets.forEach((target, index) => {
      const price = prices[index];
      target.price.textContent = money(price.first);
      target.period.textContent = price.first === price.renewal ? "/month" : "first month";
      target.note.textContent = offerNote(price);
    });
    const promoted = data.signupOpen && isYearEndOffer(prices);
    showYearEnd(promoted);
    clearTimeout(expiryTimer);
    const remaining = expires - Date.now();
    if (promoted && remaining > 0 && remaining < 2_147_000_000) {
      expiryTimer = setTimeout(() => {
        showYearEnd(false);
        resetPrices();
        signup.hidden = true;
        status.textContent = "Checking current prices.";
        void refresh();
      }, remaining);
    }

    status.textContent = data.signupOpen ? "" : "New signups aren’t open yet.";
    signup.hidden = !data.signupOpen;
  } catch {
    showYearEnd(false);
    resetPrices();
    signup.hidden = true;
    status.textContent = "Showing regular prices. Current offers and signup availability could not be verified.";
  } finally {
    reading = false;
  }
}

function resetPrices() {
  for (const target of targets) {
    target.price.textContent = target.baseline;
    target.period.textContent = "/month";
    target.note.textContent = "";
  }
}

if (targets.length && status && signup) {
  void refresh();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void refresh(); });
  setInterval(() => { if (!document.hidden) void refresh(); }, 60_000);
}
