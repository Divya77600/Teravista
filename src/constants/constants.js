export const LEAD_STATUS = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  PROPOSAL: 'Site Visit',
  WON: 'Won',
  LOST: 'Lost'
};

export const USER_ROLES = {
  ADMIN: 'Admin',
  EXECUTIVE: 'Executive'
};

// Office geofence for executive attendance. A check-in is recorded only when the
// executive is within `radiusM` metres of this point.
export const OFFICE_LOCATION = {
  lat: 12.8225,
  lng: 77.6278,
  radiusM: 1000,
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
