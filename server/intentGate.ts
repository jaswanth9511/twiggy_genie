export type IntentBucket = 'GREETING' | 'FOOD_ORDER' | 'WEBSITE_SUPPORT' | 'OFF_TOPIC';

export type SupportQuickActionId =
  | 'recalculate_cart'
  | 'open_safety'
  | 'open_wallet'
  | 'open_addresses'
  | 'retry_images'
  | 'test_payment'
  | 'refresh_orders';

export interface SupportQuickAction {
  id: SupportQuickActionId;
  label: string;
}

export const OFF_TOPIC_REFUSAL =
  "I can only help with Twiggy food orders and website issues. Tell me what you'd like to eat, or let me know if something on the site isn't working.";

export const GREETING_REPLY =
  'Hi! I can help you order safe food on Twiggy or troubleshoot any website issue like cart, wallet, payments, or images—what would you like to do?';

const PURE_GREETING_RE =
  /^(hi+|hello+|hey+|helo+|hii+|namaste|namaskar|hola|yo|good\s+(morning|afternoon|evening|night)|sup|how\s+are\s+you(\s+doing)?|what'?s\s+up|thanks|thank\s+you|ok|okay|bye|goodbye|see\s+ya)[!.,?\s]*$/i;

const FOOD_ORDER_RE =
  /\b(biryani|dosa|idli|vada|upma|pongal|uttapam|paneer|masala|curry|dal|makhani|paratha|naan|roti|chole|rajma|tikka|pulao|rice|fried\s*rice|noodle|noodles|hakka|manchurian|momo|momos|spring\s*roll|chaat|pani\s*puri|bhel|dabeli|vada\s*pav|pav\s*bhaji|samosa|kathi|roll|prawn|fish|crab|seafood|chicken|mutton|egg|veg|non[\s-]?veg|jain|eggetarian|vegan|salad|quinoa|khichdi|thali|gulab\s*jamun|rasmalai|brownie|custard|chikki|dessert|sweet|cake|ice\s*cream|kulfi|lassi|drink|food|meal|lunch|dinner|breakfast|snack|eat|hungry|craving|crave|order|reorder|menu|restaurant|dish|dishes|spicy|mild|peanut|shellfish|dairy|gluten|soy|sesame|treenut|nut|allergen|allergy|under\s*₹?\s*\d+|budget|delivery|eta|track|cancel|preview|place\s+my\s+order|add\s+to\s+cart|remove\s+from\s+cart|confirm|bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune|khana|bhookh|bhook|mangwa|mangao|chahiye|batao)\b/i;

const WEBSITE_SUPPORT_RE =
  /\b(cart\s+(bug|wrong|broken|stuck|empty|math|total|amount|error|issue|problem|not\s+updating|mismatch)|wrong\s+(total|amount|price|bill)|wallet|balance|top[\s-]?up|add\s+money|refund|razorpay|netbanking|payment\s+(fail|failed|error|issue|stuck|declined|not\s+working|gateway|page|problem)|upi\s+(fail|error|issue|not\s+working)|card\s+(fail|error|declined|rejected|not\s+working)|otp|login|log\s*in|sign[\s-]?in|sign[\s-]?up|logout|account|password|image|images|photo|photos|picture|pictures|duplicate|same\s+(image|photo|picture)|logo|logos|broken\s+image|not\s+loading|loading|stuck|freeze|frozen|crash|error|bug|issue|problem|glitch|refresh|reload|mic|microphone|voice|speech|transcribe|permission|speaker|sound|audio|button\s+not\s+working|site\s+not\s+working|website\s+(issue|bug|broken|slow|error|problem)|how\s+(do\s+i|to)\s+(use|pay|add|change|update|fix|reset|enable|allow)|why\s+(is|can'?t|won'?t|did|isn'?t)\s+(my|the|it)|safety\s+preference|address\s+(issue|missing|not\s+saving|error)|coupon\s+(not\s+working|invalid|issue|error|problem|why)|help\s+with\s+(the\s+)?(site|app|website|wallet|cart|payment|login|mic))\b/i;

const SHORT_CONFIRM_RE =
  /^(yes|yep|yeah|sure|confirm|confirmed|go\s+ahead|proceed|do\s+it|place\s+it|haan|ha|ji|bilkul|yes\s*,?\s*i\s+(confirm|want|approve).{0,60})$/i;

const CLEAR_OFF_TOPIC_RE =
  /\b(cricket|football|soccer|basketball|tennis|badminton|match|score|ipl|fifa|world\s+cup|movie|movies|film|actor|actress|song|lyrics|music\s+video|weather|temperature|forecast|stock|stocks|crypto|bitcoin|share\s+price|news|election|president|prime\s+minister|politics|capital\s+of|who\s+invented|who\s+wrote|poem|essay|story\s+about|joke|jokes|riddle|math\s+homework|homework|calculus|derivative|integral|quantum|physics|chemistry|biology|history|geography|translate\s+this|coding|python\s+code|javascript\s+code|write\s+code|write\s+a\s+program|debug\s+my\s+code|resume|cover\s+letter|horoscope|relationship\s+advice|medical\s+advice|doctor|general\s+trivia|trivia)\b/i;

/**
 * Deterministic 4-bucket intent gate enforced in server code BEFORE invoking
 * the main food-ordering Gemini agent.
 */
export function classifyIntentFast(
  message: string,
  hasPendingOrderConfirmation = false
): IntentBucket | null {
  const text = message.trim();
  if (!text) return 'GREETING';

  if (PURE_GREETING_RE.test(text)) {
    return 'GREETING';
  }

  // Allow short confirmations ONLY when there is an active preview/confirmation lock
  if (hasPendingOrderConfirmation && SHORT_CONFIRM_RE.test(text)) {
    return 'FOOD_ORDER';
  }

  // Strong restaurant ID reference like R023 / R058 / R118
  const mentionsRestaurantId = /\bR\d{3}\b/i.test(text);

  // Check clear support issues first when user asks "why is my cart amount wrong" or "duplicate biryani images"
  const isSupport = WEBSITE_SUPPORT_RE.test(text);
  const isFood = FOOD_ORDER_RE.test(text) || mentionsRestaurantId;
  const isOffTopic = CLEAR_OFF_TOPIC_RE.test(text);

  if (isSupport && !/\b(place\s+order|add\s+.+\s+to\s+cart|search\s+for|find\s+me)\b/i.test(text)) {
    return 'WEBSITE_SUPPORT';
  }

  if (isOffTopic && !isFood && !isSupport) {
    return 'OFF_TOPIC';
  }

  if (isFood) {
    return 'FOOD_ORDER';
  }

  if (isSupport) {
    return 'WEBSITE_SUPPORT';
  }

  // Unknown/ambiguous: caller may classify with a tiny fast Gemini call or fall back to OFF_TOPIC
  return null;
}

export function selectSupportQuickActions(message: string): SupportQuickAction[] {
  const t = message.toLowerCase();
  const actions: SupportQuickAction[] = [];
  const push = (id: SupportQuickActionId, label: string) => {
    if (!actions.some((a) => a.id === id) && actions.length < 4) {
      actions.push({ id, label });
    }
  };

  if (/\b(cart|total|amount|bill|tax|gst|price|coupon)\b/.test(t)) {
    push('recalculate_cart', 'Recalculate Cart');
  }
  if (/\b(wallet|balance|top[\s-]?up|refund|money)\b/.test(t)) {
    push('open_wallet', 'Open Wallet Top-Up');
  }
  if (/\b(payment|pay|upi|card|razorpay|netbanking|otp|checkout)\b/.test(t)) {
    push('test_payment', 'Test Payment Step');
  }
  if (/\b(image|photo|picture|logo|broken|duplicate|loading)\b/.test(t)) {
    push('retry_images', 'Retry Loading Images');
  }
  if (/\b(allergen|diet|veg|jain|safe|blocked|preference)\b/.test(t)) {
    push('open_safety', 'Open Safety Preferences');
  }
  if (/\b(address|city|location|delivery|baker)\b/.test(t)) {
    push('open_addresses', 'Open Saved Addresses');
  }
  if (/\b(order|track|status|stuck|cancel)\b/.test(t)) {
    push('refresh_orders', 'Refresh Order Tracker');
  }

  if (actions.length === 0) {
    push('recalculate_cart', 'Recalculate Cart');
    push('open_wallet', 'Open Wallet Top-Up');
    push('retry_images', 'Retry Loading Images');
  }
  return actions;
}
