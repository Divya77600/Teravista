import React, { createContext, useContext, useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Modal, FlatList, TouchableOpacity } from 'react-native';

/**
 * App-wide dialog helpers that work identically on web and native.
 *
 * React Native's `Alert.alert(title, msg, buttons)` ignores the `buttons`
 * array on web (it falls back to window.alert), so confirmations and option
 * pickers built on it silently do nothing. This provider renders its own
 * <Modal> and exposes Promise-based imperative APIs instead:
 *
 *   const { confirm, select } = useDialog();
 *   if (await confirm({ title: 'Delete?', message: '...' , destructive: true })) { ... }
 *   const choice = await select({ title: 'Assign', options: ['A', 'B'] }); // null if cancelled
 */
const DialogContext = createContext(null);

export const useDialog = () => {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error('useDialog must be used within a DialogProvider');
  }
  return ctx;
};

export const DialogProvider = ({ children }) => {
  const [dialog, setDialog] = useState(null);
  const resolverRef = useRef(null);

  const close = useCallback((result) => {
    setDialog(null);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    if (resolve) resolve(result);
  }, []);

  // Yes/No confirmation. Resolves true if confirmed, false otherwise.
  const confirm = useCallback((opts = {}) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        kind: 'confirm',
        title: opts.title || 'Confirm',
        message: opts.message || '',
        confirmText: opts.confirmText || 'OK',
        cancelText: opts.cancelText || 'Cancel',
        destructive: !!opts.destructive,
      });
    });
  }, []);

  // Informational dialog with a single button. Resolves when dismissed.
  const alert = useCallback((opts = {}) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        kind: 'confirm',
        title: opts.title || '',
        message: opts.message || '',
        confirmText: opts.confirmText || 'OK',
        cancelText: null, // single-button
        destructive: false,
      });
    });
  }, []);

  // Option picker. Resolves the chosen value, or null if dismissed.
  // `options` may be an array of strings, or of { label, value } objects.
  const select = useCallback((opts = {}) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      const options = (opts.options || []).map((o) =>
        typeof o === 'object' && o !== null ? o : { label: String(o), value: o }
      );
      setDialog({
        kind: 'select',
        title: opts.title || 'Select',
        options,
        value: opts.value,
      });
    });
  }, []);

  const value = { confirm, select, alert };

  return (
    <DialogContext.Provider value={value}>
      {children}

      <Modal
        visible={!!dialog}
        transparent
        animationType="fade"
        onRequestClose={() => close(dialog?.kind === 'confirm' ? false : null)}
      >
        <TouchableOpacity
          style={styles.overlay}
          activeOpacity={1}
          onPress={() => close(dialog?.kind === 'confirm' ? false : null)}
        >
          {/* Stop taps inside the card from dismissing the dialog. */}
          <TouchableOpacity activeOpacity={1} style={styles.card} onPress={() => {}}>
            <Text style={styles.title}>{dialog?.title}</Text>

            {dialog?.kind === 'confirm' && (
              <>
                {!!dialog.message && <Text style={styles.message}>{dialog.message}</Text>}
                <View style={styles.buttonRow}>
                  {dialog.cancelText != null && (
                    <TouchableOpacity
                      style={[styles.button, styles.buttonNeutral]}
                      onPress={() => close(false)}
                    >
                      <Text style={styles.buttonNeutralText}>{dialog.cancelText}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[styles.button, dialog.destructive ? styles.buttonDestructive : styles.buttonPrimary]}
                    onPress={() => close(true)}
                  >
                    <Text style={styles.buttonPrimaryText}>{dialog.confirmText}</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {dialog?.kind === 'select' && (
              <>
                <FlatList
                  style={styles.list}
                  data={dialog.options}
                  keyExtractor={(item, index) => `${item.value}-${index}`}
                  renderItem={({ item }) => (
                    <TouchableOpacity style={styles.option} onPress={() => close(item.value)}>
                      <Text style={[
                        styles.optionText,
                        item.value === dialog.value && styles.optionTextSelected,
                      ]}>
                        {item.label}
                      </Text>
                      {item.value === dialog.value && <Text style={styles.check}>✓</Text>}
                    </TouchableOpacity>
                  )}
                />
                <TouchableOpacity style={styles.cancel} onPress={() => close(null)}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </DialogContext.Provider>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    width: '100%',
    maxWidth: 400,
    maxHeight: '70%',
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  message: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  button: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 8,
    marginLeft: 10,
  },
  buttonNeutral: {
    backgroundColor: '#f0f0f0',
  },
  buttonNeutralText: {
    color: '#333',
    fontSize: 15,
    fontWeight: '600',
  },
  buttonPrimary: {
    backgroundColor: '#007AFF',
  },
  buttonDestructive: {
    backgroundColor: '#FF3B30',
  },
  buttonPrimaryText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  list: {
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
  },
  optionText: {
    fontSize: 16,
    color: '#333',
  },
  optionTextSelected: {
    color: '#007AFF',
    fontWeight: '600',
  },
  check: {
    fontSize: 16,
    color: '#007AFF',
    fontWeight: 'bold',
  },
  cancel: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 16,
    color: '#FF3B30',
    fontWeight: '600',
  },
});
