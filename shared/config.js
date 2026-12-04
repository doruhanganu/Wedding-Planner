// Reference data and default constants. Every number the planner uses lives here (or in a
// wedding's own overrides), never inside the calculation code.

export const SLOT_TYPES = [
  { value: 'civil_ceremony', label: 'Civil ceremony' },
  { value: 'religious_ceremony', label: 'Religious ceremony' },
  { value: 'reception', label: 'Reception' },
  { value: 'after_party', label: 'After-party' },
];

export const STYLES = [
  { value: 'classic', label: 'Classic', description: 'Formal, symmetrical, white and gold.' },
  { value: 'rustic', label: 'Rustic', description: 'Barn or farm venue, wood, natural textures.' },
  { value: 'boho', label: 'Boho', description: 'Relaxed, outdoor, dried flowers and soft colors.' },
  { value: 'modern', label: 'Modern', description: 'Clean lines, minimal decoration, city venue.' },
  { value: 'glamour', label: 'Glamour', description: 'Ballroom, crystals, evening dress code.' },
  { value: 'vintage', label: 'Vintage', description: 'Lace, old photographs, retro music.' },
  { value: 'garden', label: 'Garden', description: 'Daytime, outdoor, lots of greenery.' },
  { value: 'traditional', label: 'Traditional', description: 'Local customs, folk music, family-style food.' },
];

export const DATE_STATUS = ['set', 'estimated', 'undecided'];
export const SEASONS = ['spring', 'summer', 'fall', 'winter'];
export const DRINK_MODES = [
  { value: 'quantities', label: 'We buy the drinks (show quantities)' },
  { value: 'cost', label: 'Drinks are in the venue menu (show cost)' },
];

export const MEMBER_ROLES = ['partner', 'parent', 'witness', 'guest_of_honor'];
export const PERMISSIONS = ['owner', 'editor', 'viewer'];

export const LANGUAGES = ['en', 'ro', 'de', 'it', 'fr'];
export const AGE_GROUPS = ['child', 'teen', 'adult', 'senior'];
export const SIDES = ['partner_a', 'partner_b', 'both'];

/** Invented regions with price levels used by the planner (currency: USD). */
export const REGIONS = [
  { value: 'north_vale', label: 'North Vale', bandCost: 3200, djCost: 900, drinksPerGuest: 22, minCateringPerGuest: 45 },
  { value: 'riverside', label: 'Riverside', bandCost: 2800, djCost: 800, drinksPerGuest: 19, minCateringPerGuest: 40 },
  { value: 'old_harbour', label: 'Old Harbour', bandCost: 4100, djCost: 1200, drinksPerGuest: 27, minCateringPerGuest: 58 },
  { value: 'highmoor', label: 'Highmoor', bandCost: 2300, djCost: 650, drinksPerGuest: 16, minCateringPerGuest: 32 },
  { value: 'east_plains', label: 'East Plains', bandCost: 2100, djCost: 600, drinksPerGuest: 15, minCateringPerGuest: 30 },
];

export const BUDGET_CATEGORIES = [
  { value: 'venue_catering', label: 'Venue and catering', share: 0.48 },
  { value: 'photo_video', label: 'Photo and video', share: 0.11 },
  { value: 'music', label: 'Music', share: 0.09 },
  { value: 'decor_flowers', label: 'Decor and flowers', share: 0.09 },
  { value: 'outfits', label: 'Outfits', share: 0.08 },
  { value: 'drinks', label: 'Drinks (cost mode only)', share: 0.06 },
  { value: 'stationery_cake', label: 'Invitations, favors and cake', share: 0.05 },
  { value: 'other', label: 'Other and contingency', share: 0.04 },
];

/** Planner constants. Phase 0 uses fixed averages; see ROADMAP phase 3 for the Monte Carlo model. */
export const PLANNER_DEFAULTS = {
  drinksPerAdultHour: 0.75, // standard drinks per adult per hour, average over all guests
  drinkShares: { wine: 0.4, beer: 0.2, spirits: 0.15 },
  wineGlassMl: 150,
  wineBottleMl: 750,
  beerBottleMl: 330,
  spiritsShotMl: 50,
  spiritsBottleMl: 700,
  waterLitersPerGuestHour: 0.5,
  juiceLitersPerGuestHour: 0.3,
  guestsPerChampagneBottle: 7,
  safetyBuffer: 0.1,
  cakeGramsPerGuest: 120,
  candyBarKgPerGuest: 0.15,
  ceremonySweetsKgPerGuest: 0.1,
  m2PerGuest: 1.8,
  m2PerGuestMin: 1.5,
  m2PerGuestMax: 2.0,
  guestsPerRoundTable: 10,
  musicShare: 0.09,
  bandMinGuests: 80,
  fullBandMinGuests: 200,
  priorityStep: 0.15, // how much a category's share moves per rank of priority
};

/** Seating weights used by the score in shared/seating.js. Hard rules are not weights. */
export const SEATING_WEIGHTS = {
  apartPreference: 10, // a "wants to sit with" pair at different tables
  languageMismatch: 4, // a guest with nobody sharing their language at the table
  ageSpread: 1, // per age group step between the youngest and oldest adult at a table
  childNotAtKidsTable: 3, // a child (without their household) away from the kids table, if there is one
  lonelyGuest: 3, // a guest with nobody from their household, their side or their preference list at the table
  emptySeats: 0.2, // per empty seat at a used table
};

/** Vendor plans (simulated billing, USD). */
export const VENDOR_TIERS = [
  { value: 'basic', label: 'Basic', leadPrice: 2, monthly: 20 },
  { value: 'standard', label: 'Standard', leadPrice: 4, monthly: 40 },
  { value: 'premium', label: 'Premium', leadPrice: 8, monthly: 90 },
];

export const BILLING_TIME_ZONE = 'America/Los_Angeles';

export function label(list, value) {
  return list.find((x) => x.value === value)?.label ?? value;
}
