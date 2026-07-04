import { Alert } from 'react-native';
// SDK 54+ moved the classic file APIs to the "/legacy" subpath.
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

// Quote a value for CSV if it contains a comma, quote or newline.
const escapeCsv = (val) => {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
};

// createdAt may be a Firestore Timestamp, ISO string or Date.
const toDateStr = (value) => {
  if (!value) return '';
  if (typeof value.toDate === 'function') return value.toDate().toLocaleString();
  const d = new Date(value);
  return isNaN(d.getTime()) ? '' : d.toLocaleString();
};

/**
 * Export the given leads to a CSV file and open the share sheet
 * (save to Files/Drive, email, etc.). Excel and Google Sheets open CSV natively.
 *
 * @param {Array} leads       The leads to export (already filtered by the caller).
 * @param {Array} executives  Optional user list to resolve assignedTo (uid -> name).
 */
export const exportLeadsToCsv = async (leads, executives = []) => {
  try {
    if (!leads || leads.length === 0) {
      Alert.alert('No leads', 'There are no leads to export.');
      return;
    }

    const nameByUid = {};
    executives.forEach((e) => {
      if (e?.uid) nameByUid[e.uid] = e.name;
    });

    const headers = [
      'Name', 'Email', 'Phone', 'Status', 'Villa Type', 'Budget',
      'Source', 'Assigned To', 'Address', 'Notes', 'Created At',
    ];

    const rows = leads.map((l) =>
      [
        l.name,
        l.email,
        l.phone,
        l.status,
        l.villaType,
        l.budget,
        l.source,
        nameByUid[l.assignedTo] || (l.assignedTo ? 'Assigned' : 'Unassigned'),
        l.address,
        l.notes,
        toDateStr(l.createdAt),
      ]
        .map(escapeCsv)
        .join(',')
    );

    // Prepend a BOM so Excel reads UTF-8 correctly.
    const csv = '﻿' + [headers.join(','), ...rows].join('\n');

    const fileUri = `${FileSystem.cacheDirectory}leads-${Date.now()}.csv`;
    await FileSystem.writeAsStringAsync(fileUri, csv, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert('Sharing unavailable', 'Sharing is not available on this device.');
      return;
    }

    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Leads',
      UTI: 'public.comma-separated-values-text',
    });
  } catch (error) {
    console.error('Error exporting leads:', error);
    Alert.alert('Export failed', 'Could not export leads. Please try again.');
  }
};
