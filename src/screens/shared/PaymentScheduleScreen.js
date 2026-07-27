import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  StatusBar,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { useDialog } from '../../context/DialogContext';
import { getVilla, saveVilla } from '../../services/firestoreService';

/* ------------------------------------------------------------------ */
/* Template definitions (fixed rates/percentages per the PDF)          */
/* ------------------------------------------------------------------ */

const MAINTENANCE_RATE = 40;   // ₹/sqft of super built-up area
const STAMP_DUTY_RATE = 0.0765; // 7.65% of plot cost
const LEGAL_CHARGE = 50000;
const CORPUS_FUND = 100000;

const TEMPLATES = {
  A: {
    key: 'A',
    label: 'Template A',
    hasEastGarden: false,
    hasClubHouse: false,
    hasAmenities: false,
    hasGST: false,
    amenitiesRate: 0,
    gstRate: 0,
    // Down payment: 20% of sale price, split 75% plot / 25% construction.
    downMode: 'sale',
    downSalePct: 0.20,
    plotDownShare: 0.75,
    constrDownShare: 0.25,
    stages: [
      { label: 'Stage - I - Commencement of Footings (15%)', pct: 0.15 },
      { label: 'Stage - II - Completion of Ground Floor Roof Slab (10%)', pct: 0.10 },
      { label: 'Stage - III - Completion of First Floor Roof Slab (10%)', pct: 0.10 },
      { label: 'Stage - IV - Completion of Second Floor Roof Slab (10%)', pct: 0.10 },
      { label: 'Stage - V - Completion of Third Floor Roof Slab (10%)', pct: 0.10 },
      { label: 'Stage - VI - Completion of Plastering (10%)', pct: 0.10 },
      { label: 'Stage - VII - Completion of Flooring and tile work (15%)', pct: 0.15 },
      { label: 'Stage - VIII - Completion of Electric, Plumbing, Painting (15%)', pct: 0.15 },
      { label: 'Stage - IX - Handover (5%)', pct: 0.05 },
    ],
  },
  B: {
    key: 'B',
    label: 'Template B',
    hasEastGarden: true,
    hasClubHouse: true,
    hasAmenities: true,
    hasGST: false,
    amenitiesRate: 200, // ₹/sqft of super built-up area
    gstRate: 0.05,
    // Down payment: 25% of plot cost + 15% of construction cost.
    downMode: 'component',
    plotDownPct: 0.25,
    constrDownPct: 0.15,
    stages: [
      { label: 'Stage - I - Completion of Footings (15%)', pct: 0.15 },
      { label: 'Stage - II - Completion of Ground Floor Roof Slab (15%)', pct: 0.15 },
      { label: 'Stage - III - Completion of First Floor Roof Slab (15%)', pct: 0.15 },
      { label: 'Stage - IV - Completion of Second Floor Roof Slab (15%)', pct: 0.15 },
      { label: 'Stage - V - Completion of Tiles (15%)', pct: 0.15 },
      { label: 'Stage - VI - Completion of Doors & Windows (15%)', pct: 0.15 },
      { label: 'Stage - VII - Completion of Painting (5%)', pct: 0.05 },
      { label: 'Stage - VIII - Completion of CP Fittings (3%)', pct: 0.03 },
      { label: 'Stage - IX - Handover (2%)', pct: 0.02 },
    ],
  },
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

// Parse a possibly-formatted numeric string to a number (0 if invalid).
const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// Currency formatting matching the sheet (comma grouping, up to 2 decimals).
const money = (v) => `₹ ${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

// Compute every derived value from the yellow inputs for the given template.
const computeSchedule = (t, inp) => {
  const superArea = num(inp.superBuiltUpArea);
  const rate = num(inp.ratePerSqft);
  const plotCost = num(inp.plotCost);
  const corner = num(inp.cornerPremium);
  const eastGarden = t.hasEastGarden ? num(inp.eastGardenCharges) : 0;
  const clubHouse = t.hasClubHouse ? num(inp.clubHouse) : 0;
  const amenities = t.hasAmenities ? num(inp.amenities) : 0;

  const unitValue = rate * superArea;
  const baseA = unitValue + corner + eastGarden + clubHouse + amenities;
  const gst = t.hasGST ? baseA * t.gstRate : 0;
  const grandTotal = baseA + gst;
  const salePrice = grandTotal;
  const constructionCost = salePrice - plotCost;

  // Template-suggested down payments (used as defaults when the user hasn't
  // entered an explicit amount).
  let plotDownDefault, constrDownDefault;
  if (t.downMode === 'sale') {
    const down = salePrice * t.downSalePct;
    plotDownDefault = down * t.plotDownShare;
    constrDownDefault = down * t.constrDownShare;
  } else {
    plotDownDefault = plotCost * t.plotDownPct;
    constrDownDefault = constructionCost * t.constrDownPct;
  }
  // A blank input ('' / null) falls back to the template default; an entered
  // value (including 0) overrides it.
  const hasVal = (v) => v !== '' && v != null;
  const plotDown = hasVal(inp.plotDown) ? num(inp.plotDown) : plotDownDefault;
  const constrDown = hasVal(inp.constrDown) ? num(inp.constrDown) : constrDownDefault;
  const plotBank = plotCost - plotDown;
  const constrBank = constructionCost - constrDown;

  const stages = t.stages.map((s) => ({ label: s.label, amount: Math.round(s.pct * constrBank) }));

  return {
    superArea,
    unitValue,
    amenities,
    eastGarden,
    clubHouse,
    corner,
    baseA,
    gst,
    grandTotal,
    salePrice,
    plotCost,
    constructionCost,
    plotDown,
    plotDownDefault,
    plotBank,
    constrDown,
    constrDownDefault,
    constrBank,
    stages,
    maintenance: MAINTENANCE_RATE * superArea,
    stampDuty: STAMP_DUTY_RATE * plotCost,
    legal: LEGAL_CHARGE,
    corpus: CORPUS_FUND,
  };
};

/* ------------------------------------------------------------------ */
/* Small presentational rows                                          */
/* ------------------------------------------------------------------ */

const InputRow = ({ label, value, onChangeText, keyboardType = 'numeric', placeholder = '0' }) => (
  <View style={styles.row}>
    <Text style={styles.rowLabel}>{label}</Text>
    <TextInput
      style={[styles.rowInput, styles.editable]}
      value={value}
      onChangeText={onChangeText}
      keyboardType={keyboardType}
      placeholder={placeholder}
      placeholderTextColor="#bbb"
    />
  </View>
);

const CalcRow = ({ label, value, strong }) => (
  <View style={styles.row}>
    <Text style={[styles.rowLabel, strong && styles.strongLabel]}>{label}</Text>
    <Text style={[styles.rowValue, strong && styles.strongValue]}>{value}</Text>
  </View>
);

const SectionTitle = ({ children }) => <Text style={styles.sectionTitle}>{children}</Text>;

/* ------------------------------------------------------------------ */
/* Screen                                                             */
/* ------------------------------------------------------------------ */

const PaymentScheduleScreen = ({ route, navigation }) => {
  const { select } = useDialog();
  const villaId = route?.params?.villaId;
  const villaNumber = route?.params?.villaNumber;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [villa, setVilla] = useState(null);

  // Yellow (editable) inputs.
  const [templateKey, setTemplateKey] = useState('A');
  const [customerName, setCustomerName] = useState('');
  const [ratePerSqft, setRatePerSqft] = useState('');
  const [superBuiltUpArea, setSuperBuiltUpArea] = useState('');
  const [plotArea, setPlotArea] = useState('');
  const [plotCost, setPlotCost] = useState('');
  const [cornerPremium, setCornerPremium] = useState('');
  const [eastGardenCharges, setEastGardenCharges] = useState('');
  const [clubHouse, setClubHouse] = useState('');
  const [amenities, setAmenities] = useState('');
  // Down payments: blank = use the template's suggested amount, or type to override.
  const [plotDown, setPlotDown] = useState('');
  const [constrDown, setConstrDown] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const v = await getVilla(villaId);
        if (!active) return;
        setVilla(v);
        const ps = (v && v.paymentSchedule) || {};
        setTemplateKey(ps.template || 'A');
        setCustomerName(ps.customerName || '');
        setRatePerSqft(ps.ratePerSqft ? String(ps.ratePerSqft) : '');
        setSuperBuiltUpArea(v?.superBuiltUpArea ? String(v.superBuiltUpArea) : '');
        setPlotArea(v?.plotArea ? String(v.plotArea) : '');
        setPlotCost(ps.plotCost ? String(ps.plotCost) : '');
        setCornerPremium(ps.cornerPremium ? String(ps.cornerPremium) : '');
        setEastGardenCharges(ps.eastGardenCharges ? String(ps.eastGardenCharges) : '');
        setClubHouse(ps.clubHouse ? String(ps.clubHouse) : '');
        setAmenities(ps.amenities ? String(ps.amenities) : '');
        setPlotDown(ps.plotDown != null ? String(ps.plotDown) : '');
        setConstrDown(ps.constrDown != null ? String(ps.constrDown) : '');
      } catch (e) {
        console.error('load villa error:', e);
        Alert.alert('Error', 'Could not load villa details.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [villaId]);

  const t = TEMPLATES[templateKey];
  const c = computeSchedule(t, {
    ratePerSqft,
    superBuiltUpArea,
    plotArea,
    plotCost,
    cornerPremium,
    eastGardenCharges,
    clubHouse,
    amenities,
    plotDown,
    constrDown,
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveVilla(villaId, {
        plotArea: num(plotArea),
        superBuiltUpArea: num(superBuiltUpArea),
        paymentSchedule: {
          template: templateKey,
          customerName: customerName.trim(),
          ratePerSqft: num(ratePerSqft),
          plotCost: num(plotCost),
          cornerPremium: num(cornerPremium),
          eastGardenCharges: num(eastGardenCharges),
          clubHouse: num(clubHouse),
          amenities: num(amenities),
          plotDown: plotDown.trim() === '' ? null : num(plotDown),
          constrDown: constrDown.trim() === '' ? null : num(constrDown),
        },
      });
      Alert.alert('Saved', 'Payment schedule saved successfully.');
    } catch (e) {
      console.error('save payment schedule error:', e);
      Alert.alert('Error', 'Failed to save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Build a self-contained, printable HTML document for the given template keys
  // (['A'], ['B'], or ['A','B']) — shared inputs, each computed with its own rules.
  const buildHtml = (keys) => {
    const name = villa?.name || `Villa ${villaNumber || (villaId || '').replace('villa-', '')}`;
    const type = villa?.villaType || '—';
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
    const row = (label, value, strong) =>
      `<tr class="${strong ? 'strong' : ''}"><td class="l">${esc(label)}</td><td class="v">${esc(value)}</td></tr>`;
    const sectionTable = (title, rows) => `<h3>${esc(title)}</h3><table>${rows.join('')}</table>`;
    const areaTxt = (v) => (v ? `${Number(v).toLocaleString('en-US')} sqft` : '—');

    const inputs = {
      ratePerSqft, superBuiltUpArea, plotArea, plotCost,
      cornerPremium, eastGardenCharges, clubHouse, amenities, plotDown, constrDown,
    };

    // Render every section for one template.
    const templateBlock = (tpl) => {
      const cc = computeSchedule(tpl, inputs);
      const valueRows = [
        row('Rate per Sqft', money(num(ratePerSqft))),
        row('Super Build-up Area', areaTxt(num(superBuiltUpArea))),
        row('Plot Area', areaTxt(num(plotArea))),
        row('Unit / Villa Value', money(cc.unitValue)),
      ];
      if (tpl.hasEastGarden) valueRows.push(row('East/Garden Facing Charges', money(cc.eastGarden)));
      valueRows.push(row('Corner / Cul-de-sac Premium', money(cc.corner)));
      if (tpl.hasClubHouse) valueRows.push(row('Club House', money(cc.clubHouse)));
      if (tpl.hasAmenities) valueRows.push(row('Amenities', money(cc.amenities)));
      valueRows.push(row('Total Base Price (A)', money(cc.baseA), true));
      if (tpl.hasGST) valueRows.push(row('GST @ 5%', money(cc.gst)));
      valueRows.push(row('Grand Total', money(cc.grandTotal), true));

      const scheduleRows = [
        row('Total Sale Price', money(cc.salePrice), true),
        row('Plot Cost', money(cc.plotCost)),
        row('Plot — Down Payment', money(cc.plotDown)),
        row('Plot — Bank Contribution', money(cc.plotBank)),
        row('Construction Cost ( inc GST)', money(cc.constructionCost), true),
        row('Construction — Down Payment', money(cc.constrDown)),
        row('Construction — Bank Loan (installments)', money(cc.constrBank)),
      ];
      const stageRows = cc.stages.map((s) => row(s.label, money(s.amount)));
      const chargeRows = [
        row('Maintenance 1st year (@40/sft)', money(cc.maintenance)),
        row('Stamp Duty (7.65%)', money(cc.stampDuty)),
        row('Legal charge @ registration', money(cc.legal)),
        row('Corpus Fund', money(cc.corpus)),
      ];
      return `<h2 class="tpl">${esc(tpl.label)}</h2>` +
        sectionTable('Villa Value', valueRows) +
        sectionTable('Payment Schedule', scheduleRows) +
        sectionTable('Stage Wise Payments — Bank Contribution', stageRows) +
        sectionTable('Other Charges', chargeRows);
    };

    return `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Payment Schedule — ${esc(name)}</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#222;margin:0;padding:20px;background:#fff;}
  .brand{font-size:24px;font-weight:800;color:#007AFF;margin:0;}
  .sub{font-size:15px;color:#666;margin:2px 0 14px;}
  .meta{font-size:14px;margin-bottom:16px;line-height:1.6;}
  .meta b{color:#111;}
  h2.tpl{font-size:18px;color:#111;margin:26px 0 4px;padding:8px 10px;background:#E3F2FD;border-radius:6px;}
  h3{font-size:15px;color:#007AFF;margin:16px 0 6px;border-bottom:2px solid #E3F2FD;padding-bottom:4px;}
  table{width:100%;border-collapse:collapse;}
  td{padding:6px 4px;font-size:14px;border-bottom:1px solid #f0f0f0;}
  td.l{color:#555;}
  td.v{text-align:right;font-weight:600;color:#222;white-space:nowrap;}
  tr.strong td{font-weight:800;color:#007AFF;}
  .divider{height:2px;background:#ddd;border:0;margin:28px 0;}
</style></head><body>
  <p class="brand">Mj Realty</p>
  <p class="sub">Payment Schedule</p>
  <div class="meta">
    <b>Villa No:</b> ${esc(villaNumber || (villaId || '').replace('villa-', ''))} &nbsp;·&nbsp;
    <b>Type:</b> ${esc(type)}<br/>
    <b>Customer:</b> ${esc(customerName || '—')}
  </div>
  ${keys.map((k) => templateBlock(TEMPLATES[k])).join('<hr class="divider"/>')}
</body></html>`;
  };

  const handleShare = async () => {
    // Ask which template(s) to export.
    const choice = await select({
      title: 'Download / Share',
      options: [
        { label: 'Template A', value: 'A' },
        { label: 'Template B', value: 'B' },
        { label: 'Both', value: 'BOTH' },
      ],
    });
    if (choice == null) return; // cancelled

    const keys = choice === 'BOTH' ? ['A', 'B'] : [choice];
    const suffix = choice === 'BOTH' ? 'Both' : `Template-${choice}`;

    setSharing(true);
    try {
      const html = buildHtml(keys);
      const name = (villa?.name || `Villa-${villaNumber || (villaId || '').replace('villa-', '')}`).replace(/\s+/g, '-');
      const filename = `PaymentSchedule-${name}-${suffix}.html`;

      if (Platform.OS === 'web') {
        const blob = new Blob([html], { type: 'text/html' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        return;
      }

      const fileUri = FileSystem.cacheDirectory + filename;
      await FileSystem.writeAsStringAsync(fileUri, html, { encoding: FileSystem.EncodingType.UTF8 });
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing unavailable', 'Sharing is not available on this device.');
        return;
      }
      await Sharing.shareAsync(fileUri, {
        mimeType: 'text/html',
        dialogTitle: `Payment Schedule — ${villa?.name || 'Villa'}`,
        UTI: 'public.html',
      });
    } catch (e) {
      console.error('share payment schedule error:', e);
      Alert.alert('Error', 'Could not share the payment schedule. Please try again.');
    } finally {
      setSharing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  const villaName = villa?.name || `Villa ${villaNumber || (villaId || '').replace('villa-', '')}`;
  const villaType = villa?.villaType || '—';

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="dark-content" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={26} color="#007AFF" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Payment Schedule</Text>
          <Text style={styles.headerSubtitle}>{villaName} · {villaType}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={handleShare} disabled={sharing} style={styles.shareBtn}>
            {sharing ? <ActivityIndicator size="small" color="#007AFF" /> : <Ionicons name="share-outline" size={20} color="#007AFF" />}
          </TouchableOpacity>
          <TouchableOpacity onPress={handleSave} disabled={saving} style={styles.saveBtn}>
            {saving ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="save-outline" size={20} color="#fff" />}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Template toggle */}
        <View style={styles.templateToggle}>
          {Object.values(TEMPLATES).map((tpl) => (
            <TouchableOpacity
              key={tpl.key}
              style={[styles.templateBtn, templateKey === tpl.key && styles.templateBtnActive]}
              onPress={() => setTemplateKey(tpl.key)}
            >
              <Text style={[styles.templateBtnText, templateKey === tpl.key && styles.templateBtnTextActive]}>
                {tpl.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Villa & Customer */}
        <View style={styles.card}>
          <CalcRow label="Villa No" value={String(villaNumber || (villaId || '').replace('villa-', ''))} />
          <CalcRow label="Villa Type" value={villaType} />
          <InputRow label="Name of Customer" value={customerName} onChangeText={setCustomerName} keyboardType="default" placeholder="Customer name" />
        </View>

        {/* Pricing inputs + Base price */}
        <View style={styles.card}>
          <SectionTitle>Villa Value</SectionTitle>
          <InputRow label="Rate per Sqft" value={ratePerSqft} onChangeText={setRatePerSqft} />
          <InputRow label="Super Build-up Area (Sqft)" value={superBuiltUpArea} onChangeText={setSuperBuiltUpArea} />
          <InputRow label="Plot Area (Sqft)" value={plotArea} onChangeText={setPlotArea} />
          <CalcRow label="Unit / Villa Value" value={money(c.unitValue)} />

          {t.hasEastGarden && (
            <InputRow label="East/Garden Facing Charges" value={eastGardenCharges} onChangeText={setEastGardenCharges} />
          )}
          <InputRow label="Corner / Cul-de-sac Premium" value={cornerPremium} onChangeText={setCornerPremium} />
          {t.hasClubHouse && (
            <InputRow label="Club House" value={clubHouse} onChangeText={setClubHouse} />
          )}
          {t.hasAmenities && (
            <InputRow label="Amenities" value={amenities} onChangeText={setAmenities} />
          )}

          <CalcRow label="Total Base Price (A)" value={money(c.baseA)} strong />
          {t.hasGST && <CalcRow label="GST @ 5%" value={money(c.gst)} />}
          <CalcRow label="Grand Total" value={money(c.grandTotal)} strong />
        </View>

        {/* Payment schedule */}
        <View style={styles.card}>
          <SectionTitle>Payment Schedule</SectionTitle>
          <CalcRow label="Total Sale Price" value={money(c.salePrice)} strong />

          <InputRow label="Plot Cost" value={plotCost} onChangeText={setPlotCost} />
          <InputRow
            label="Plot — Down Payment"
            value={plotDown}
            onChangeText={setPlotDown}
            placeholder={Math.round(c.plotDownDefault).toLocaleString('en-US')}
          />
          <CalcRow label="Plot — Bank Contribution" value={money(c.plotBank)} />

          <CalcRow label="Construction Cost ( inc GST)" value={money(c.constructionCost)} strong />
          <InputRow
            label="Construction — Down Payment"
            value={constrDown}
            onChangeText={setConstrDown}
            placeholder={Math.round(c.constrDownDefault).toLocaleString('en-US')}
          />
          <CalcRow label="Construction — Bank Loan (installments)" value={money(c.constrBank)} />
        </View>

        {/* Stage-wise */}
        <View style={styles.card}>
          <SectionTitle>Stage Wise Payments — Bank Contribution</SectionTitle>
          {c.stages.map((s, i) => (
            <CalcRow key={i} label={s.label} value={money(s.amount)} />
          ))}
        </View>

        {/* Other charges */}
        <View style={styles.card}>
          <SectionTitle>Other Charges</SectionTitle>
          <CalcRow label="Maintenance 1st year (@40/sft)" value={money(c.maintenance)} />
          <CalcRow label="Stamp Duty (7.65%)" value={money(c.stampDuty)} />
          <CalcRow label="Legal charge @ registration" value={money(c.legal)} />
          <CalcRow label="Corpus Fund" value={money(c.corpus)} />
        </View>

        <TouchableOpacity style={styles.saveButton} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveButtonText}>Save Payment Schedule</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 14,
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  backBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shareBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    padding: 15,
    paddingBottom: 40,
  },
  templateToggle: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 15,
  },
  templateBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#fff',
    alignItems: 'center',
  },
  templateBtnActive: {
    borderColor: '#007AFF',
    backgroundColor: '#007AFF',
  },
  templateBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
  },
  templateBtnTextActive: {
    color: '#fff',
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#007AFF',
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
  },
  rowLabel: {
    flex: 1,
    fontSize: 14,
    color: '#555',
    marginRight: 10,
  },
  strongLabel: {
    fontWeight: '700',
    color: '#333',
  },
  rowValue: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
    textAlign: 'right',
  },
  strongValue: {
    fontWeight: '800',
    color: '#007AFF',
  },
  rowInput: {
    minWidth: 120,
    maxWidth: 170,
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    textAlign: 'right',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  editable: {
    backgroundColor: '#FFF8D6', // yellow = editable, mirroring the sheet
    borderWidth: 1,
    borderColor: '#F0E08A',
  },
  saveButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 5,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default PaymentScheduleScreen;
