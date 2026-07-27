export const LEAD_STATUS = {
  NEW: 'New',
  HOT: 'Hot',
  COLD: 'Cold',
  WARM: 'Warm',
  SITE_VISIT: 'Site Visit',
  WON: 'Won',
  LOST: 'Lost',
  RNR: 'RNR',
};

// Single source of truth for status colors, used by every screen that renders a
// status badge/dot so the palette stays consistent.
export const LEAD_STATUS_COLORS = {
  [LEAD_STATUS.NEW]: '#007AFF',
  [LEAD_STATUS.HOT]: '#FF3B30',
  [LEAD_STATUS.WARM]: '#FF9500',
  [LEAD_STATUS.COLD]: '#5AC8FA',
  [LEAD_STATUS.SITE_VISIT]: '#FF2D55',
  [LEAD_STATUS.WON]: '#34C759',
  [LEAD_STATUS.LOST]: '#8E8E93',
  [LEAD_STATUS.RNR]: '#5856D6',
};

export const getLeadStatusColor = (status) => LEAD_STATUS_COLORS[status] || '#999';

// Format a stored Site-Visit datetime (ISO string or Firestore Timestamp) as
// "12 Aug 2026, 3:30 PM". Returns '' for missing/invalid values so callers can
// guard with a simple falsy check.
export const formatVisitDateTime = (value) => {
  if (!value) return '';
  const d = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export const USER_ROLES = {
  ADMIN: 'Admin',
  EXECUTIVE: 'Executive'
};

// Office geofence for executive attendance. A check-in is recorded only when the
// executive is within `radiusM` metres of this point.
export const OFFICE_LOCATION = {
  lat: 12.8151788,
  lng: 77.6231487,
  radiusM: 2500,
};

export const FOLLOW_UP_TYPES = {
  CALL: 'Call',
  SITE_VISIT: 'Site Visit',
  WHATSAPP: 'WhatsApp'
};

export const VILLA_TYPES = {
  EAST_FACING: 'East Facing',
  WEST_FACING: 'West Facing',
  SOUTH_FACING: 'South Facing',
  NORTH_FACING: 'North Facing'
};

// Facing directions for the All Villas inventory (Villa 1..86).
export const VILLA_FACING = ['North', 'South', 'East', 'West'];

// Total number of villas in the project inventory.
export const VILLA_COUNT = 86;

export const BUDGET_RANGES = [
  '50L - 1Cr',
  '1Cr - 2Cr',
  '2Cr - 5Cr',
  '5Cr - 10Cr',
  '10Cr+'
];

export const SOURCES = [
  'Website',
  'Referral',
  'Social Media',
  'Channel Partner',
  'Walk-in',
  'Other'
];
