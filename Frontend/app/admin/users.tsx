import { AppText as Text } from '../../components/ui/AppText';
import { AppTextInput as TextInput } from '../../components/ui/AppTextInput';
import { useReducedMotion } from '../../components/ui/useReducedMotion';
import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useScreenLayout } from '../../components/ui/useScreenLayout';
import {
  Lock,
  Search,
  ShieldCheck,
  Unlock,
} from '../../constants/icons';
import { useSessionPage } from '../../components/dashboard/useSessionResource';
import { LoadingSkeleton, RefreshStatus } from '../../components/ui/AsyncFeedback';
import { ApiError, ManagementAccount, stayApi } from '../../services/api';
import { useAppNotice } from '../../components/ui/AppNotice';
import { useLiveState } from '../../state/LiveState';
import { capPaginationPages } from '../../utils/frontendState';

type TabType = 'ALL' | 'CUSTOMER' | 'PARTNER' | 'ADMIN';
const ROLE_LABELS = { CUSTOMER: 'Khách hàng', PARTNER: 'Đối tác', ADMIN: 'Quản trị viên' } as const;

export default function UsersManagementScreen() {
  const { width, fontScale, gutter, insets } = useScreenLayout();
  const availableWidth = width - (width >= 1024 && fontScale < 1.3 ? 270 : 0) - gutter * 2;
  const useCards = availableWidth < 960 || fontScale >= 1.3;
  const reduced = useReducedMotion();
  const { token } = useLiveState();
  const [activeTab, setActiveTab] = useState<TabType>('ALL');
  const [enabledFilter, setEnabledFilter] = useState<'ALL' | 'ACTIVE' | 'LOCKED'>('ALL');
  const [page, setPage] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<ManagementAccount | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [targetRole, setTargetRole] = useState<ManagementAccount['role']>('CUSTOMER');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const notify = useAppNotice();
  const [actionError, setActionError] = useState('');
  const [modalError, setModalError] = useState('');

  const loadUsers = useCallback((session: string, currentPage: number) =>
    stayApi.adminUsers(
      session,
      currentPage,
      activeTab === 'ALL' ? undefined : activeTab,
      enabledFilter === 'ALL' ? undefined : enabledFilter === 'ACTIVE',
    ), [activeTab, enabledFilter]);
  const resource = useSessionPage(token, page, loadUsers, setPage);
  const users = resource.data?.content ?? [];
  const totalPages = capPaginationPages(resource.data?.totalPages ?? 0, 20);
  const loading = resource.loading || resource.refreshing;
  const error = actionError || resource.error;
  const actionsDisabled = submitting || loading || Boolean(resource.error);

  const query = searchQuery.trim().toLowerCase();
  const filteredUsers = users.filter((account) =>
    account.fullName.toLowerCase().includes(query) || account.email.toLowerCase().includes(query));

  const handleToggleLock = async (user: ManagementAccount) => {
    if (!token || actionsDisabled) return;
    const enabled = !user.enabled;
    const actionName = enabled ? 'mở khóa' : 'khóa';
    setSubmitting(true);
    setActionError('');

    try {
      await stayApi.adminUpdateUser(user.id, {
        role: user.role,
        enabled,
        reason: `${actionName} tài khoản qua trang quản trị`,
        version: user.version,
      }, token);
      notify(`Đã ${actionName} tài khoản ${user.fullName}`);
      resource.refresh();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : `Không thể ${actionName} tài khoản.`);
      if (failure instanceof ApiError && failure.code === 'CONCURRENT_UPDATE') resource.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRoleModal = (user: ManagementAccount) => {
    setSelectedUser(user);
    setTargetRole(user.role);
    setReason('');
    setModalError('');
    setModalVisible(true);
  };

  const handleSaveRole = async () => {
    const updateReason = reason.trim();
    if (!selectedUser || !token || !updateReason || actionsDisabled || targetRole === selectedUser.role) return;
    setSubmitting(true);
    setModalError('');
    try {
      await stayApi.adminUpdateUser(selectedUser.id, {
        role: targetRole,
        enabled: selectedUser.enabled,
        reason: updateReason,
        version: selectedUser.version,
      }, token);
      resource.refresh();
      notify(`Đã đổi vai trò của ${selectedUser.fullName} thành ${ROLE_LABELS[targetRole]}`);
      setModalVisible(false);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'CONCURRENT_UPDATE') {
        setModalVisible(false);
        setActionError('Tài khoản vừa được cập nhật. Kiểm tra lại thông tin trước khi đổi vai trò.');
        resource.refresh();
      } else {
        setModalError(failure instanceof Error ? failure.message : 'Không thể cập nhật vai trò.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={styles.pageTitle}>Quản lý tài khoản</Text>
          <Text style={styles.pageSubtitle}>
            Xem danh sách tài khoản, phân quyền vai trò và quản lý trạng thái hoạt động
          </Text>
        </View>

      </View>

      {!!error && (
        <View style={styles.pageControls}>
          <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => { setActionError(''); resource.refresh(); }}>
            <Text style={styles.pageAction}>Tải lại</Text>
          </Pressable>
        </View>
      )}
      {!token && <Text style={styles.pageSubtitle}>Đăng nhập bằng tài khoản quản trị để xem danh sách.</Text>}

      {/* Filter Tabs & Search Bar */}
      <View style={styles.filterBar}>
        <View style={styles.tabsRow}>
          {[
            { key: 'ALL', label: 'Tất cả' },
            { key: 'CUSTOMER', label: 'Khách hàng' },
            { key: 'PARTNER', label: 'Đối tác' },
            { key: 'ADMIN', label: 'Quản trị viên' },
          ].map((tab) => (
            <Pressable
              key={tab.key}
              style={[styles.tabButton, activeTab === tab.key && styles.tabButtonActive]}
              disabled={submitting || activeTab === tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === tab.key }}
              onPress={() => {
                setActionError('');
                setPage(0);
                setActiveTab(tab.key as TabType);
              }}
            >
              <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.searchWrapper}>
          <Search size={16} color="#9CA3AF" />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            accessibilityLabel="Lọc nhanh tên hoặc email trong trang hiện tại"
            placeholder="Lọc nhanh trong trang hiện tại..."
            placeholderTextColor="#6B7280"
            style={styles.searchInput}
          />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {([
            ['ALL', 'Mọi trạng thái (Server)'],
            ['ACTIVE', 'Đang hoạt động'],
            ['LOCKED', 'Đã khóa'],
          ] as const).map(([key, label]) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: enabledFilter === key }}
              onPress={() => { setPage(0); setEnabledFilter(key); }}
              style={[styles.actionBtn, { minHeight: 44 }, enabledFilter === key && { backgroundColor: '#EEF2FF', borderColor: '#4648D4' }]}
            >
              <Text style={[styles.actionBtnText, enabledFilter === key && { color: '#4648D4' }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {resource.refreshing && <RefreshStatus light label="Đang cập nhật danh sách tài khoản…" />}
      {/* Users Table Card */}
      <View style={styles.tableCard}>
        {!token || (error && users.length === 0) ? null : resource.loading ? (
          <LoadingSkeleton light label="Đang tải danh sách tài khoản…" />
        ) : useCards ? (
          <View testID="admin-account-cards" style={styles.accountList}>
            {filteredUsers.length === 0 && <Text style={styles.emptyText}>Không tìm thấy tài khoản phù hợp.</Text>}
            {filteredUsers.map((account) => <View key={account.id} style={styles.accountCard}>
              <Text style={styles.userNameText}>{account.fullName}</Text>
              <Text selectable style={styles.userEmailText}>{account.email}</Text>
              <View style={styles.accountDetails}>
                <Text style={styles.fieldLabel}>Vai trò</Text><Text style={styles.userPhoneText}>{ROLE_LABELS[account.role]}</Text>
                <Text style={styles.fieldLabel}>Trạng thái</Text><Text style={account.enabled ? styles.statusActiveText : styles.statusLockedText}>{account.enabled ? 'Đang hoạt động' : 'Đã khóa'}</Text>
                <Text style={styles.fieldLabel}>Số điện thoại</Text><Text selectable style={styles.userPhoneText}>{account.phone || 'Chưa cập nhật'}</Text>
              </View>
              <View style={styles.accountActions}>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: actionsDisabled }} style={styles.actionBtn} disabled={actionsDisabled} onPress={() => handleOpenRoleModal(account)}>
                  <ShieldCheck size={18} color="#4648D4" /><Text style={styles.actionBtnText}>Đổi vai trò</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: actionsDisabled }} style={[styles.actionBtn, account.enabled ? styles.lockBtn : styles.unlockBtn]} disabled={actionsDisabled} onPress={() => void handleToggleLock(account)}>
                  {account.enabled ? <Lock size={18} color="#B91C1C" /> : <Unlock size={18} color="#047857" />}
                  <Text style={[styles.actionBtnText, { color: account.enabled ? '#B91C1C' : '#047857' }]}>{account.enabled ? 'Khóa tài khoản' : 'Mở khóa'}</Text>
                </Pressable>
              </View>
            </View>)}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.table}>
              {/* Table Header */}
              <View style={styles.tableHeader}>
                <Text style={[styles.th, { width: 260 }]}>NGƯỜI DÙNG</Text>
                <Text style={[styles.th, { width: 140 }]}>VAI TRÒ</Text>
                <Text style={[styles.th, { width: 140 }]}>TRẠNG THÁI</Text>
                <Text style={[styles.th, { width: 150 }]}>SỐ ĐIỆN THOẠI</Text>
                <Text style={[styles.th, { width: 220, textAlign: 'right' }]}>THAO TÁC</Text>
              </View>

              {/* Table Body */}
              {filteredUsers.length === 0 ? (
                <View style={styles.emptyWrapper}>
                  <Text style={styles.emptyText}>Không tìm thấy tài khoản phù hợp.</Text>
                </View>
              ) : (
                filteredUsers.map((u) => {
                  const roleBadgeColor =
                    u.role === 'ADMIN'
                      ? { bg: '#F3E8FF', text: '#7E22CE', border: '#E9D5FF' }
                      : u.role === 'PARTNER'
                      ? { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' }
                      : { bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE' };

                  return (
                    <View key={u.id} style={styles.tableRow}>
                      {/* User Info */}
                      <View style={[styles.td, { width: 260, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
                        <View style={[styles.tableAvatar, { backgroundColor: roleBadgeColor.text }]}>
                          <Text style={styles.tableAvatarText}>
                            {u.fullName.charAt(0).toUpperCase()}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.userNameText}>{u.fullName}</Text>
                          <Text style={styles.userEmailText}>{u.email}</Text>
                        </View>
                      </View>

                      {/* Role */}
                      <View style={[styles.td, { width: 140 }]}>
                        <View
                          style={[
                            styles.roleBadge,
                            {
                              backgroundColor: roleBadgeColor.bg,
                              borderColor: roleBadgeColor.border,
                            },
                          ]}
                        >
                          <Text style={[styles.roleBadgeText, { color: roleBadgeColor.text }]}>
                            {ROLE_LABELS[u.role]}
                          </Text>
                        </View>
                      </View>

                      {/* Status */}
                      <View style={[styles.td, { width: 140 }]}>
                        <View
                          style={[
                            styles.statusBadge,
                            u.enabled ? styles.statusActive : styles.statusLocked,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              u.enabled ? styles.statusActiveText : styles.statusLockedText,
                            ]}
                          >
                            {u.enabled ? 'HOẠT ĐỘNG' : 'BỊ KHÓA'}
                          </Text>
                        </View>
                      </View>

                      {/* Phone */}
                      <View style={[styles.td, { width: 150 }]}>
                        <Text style={styles.userPhoneText}>{u.phone || 'Chưa cập nhật'}</Text>
                      </View>

                      {/* Actions */}
                      <View style={[styles.td, { width: 220, flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }]}>
                        <Pressable
                          style={styles.actionBtn}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: actionsDisabled }}
                          disabled={actionsDisabled}
                          onPress={() => handleOpenRoleModal(u)}
                        >
                          <ShieldCheck size={14} color="#4648D4" />
                          <Text style={styles.actionBtnText}>Đổi vai trò</Text>
                        </Pressable>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ disabled: actionsDisabled }}
                          style={[
                            styles.actionBtn,
                            u.enabled ? styles.lockBtn : styles.unlockBtn,
                          ]}
                          disabled={actionsDisabled}
                          onPress={() => void handleToggleLock(u)}
                        >
                          {u.enabled ? (
                            <Lock size={14} color="#EF4444" />
                          ) : (
                            <Unlock size={14} color="#10B981" />
                          )}
                          <Text
                            style={[
                              styles.actionBtnText,
                              { color: u.enabled ? '#EF4444' : '#10B981' },
                            ]}
                          >
                            {u.enabled ? 'Khóa' : 'Mở'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
        )}
      </View>

      {!!token && (totalPages > 1 || page > 0) && (
        <View style={styles.pageControls}>
          <Pressable accessibilityRole="button" disabled={loading || submitting || page === 0}
            onPress={() => setPage((current) => current - 1)}>
            <Text style={[styles.pageAction, page === 0 && styles.pageActionDisabled]}>Trang trước</Text>
          </Pressable>
          <Text style={styles.pageSubtitle}>{page + 1} / {Math.max(page + 1, totalPages)}</Text>
          <Pressable accessibilityRole="button" disabled={loading || submitting || page + 1 >= totalPages}
            onPress={() => setPage((current) => current + 1)}>
            <Text style={[styles.pageAction, page + 1 >= totalPages && styles.pageActionDisabled]}>Trang tiếp</Text>
          </Pressable>
        </View>
      )}

      {/* Modal: Change Role */}
      <Modal visible={modalVisible} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => { if (!submitting) setModalVisible(false); }}>
        <KeyboardAvoidingView style={[styles.modalOverlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]} enabled={Platform.OS !== 'web'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle}>Phân quyền vai trò người dùng</Text>
            <Text style={styles.modalSubtitle}>
              Tài khoản: {selectedUser?.fullName} ({selectedUser?.email})
            </Text>

            <View style={[styles.roleSelectRow, (width < 400 || fontScale >= 1.3) && styles.stack]}>
              {(['CUSTOMER', 'PARTNER', 'ADMIN'] as const).map((r) => (
                <Pressable
                  key={r}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: targetRole === r, disabled: submitting }}
                  style={[styles.roleSelectOption, targetRole === r && styles.roleSelectOptionActive]}
                  disabled={submitting}
                  onPress={() => setTargetRole(r)}
                >
                  <Text style={[styles.roleSelectText, targetRole === r && styles.roleSelectTextActive]}>
                    {ROLE_LABELS[r]}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Lý do điều chỉnh vai trò:</Text>
            <TextInput
              accessibilityLabel="Lý do điều chỉnh vai trò"
              value={reason}
              onChangeText={setReason}
              placeholder="Nhập lý do thay đổi vai trò..."
              placeholderTextColor="#6B7280"
              style={styles.reasonInput}
              editable={!submitting}
              maxLength={1000}
              multiline
            />

            {!!modalError && <Text accessibilityRole="alert" style={styles.errorText}>{modalError}</Text>}

            <View style={[styles.modalActions, (width < 400 || fontScale >= 1.3) && styles.stack]}>
              <Pressable
                accessibilityRole="button"
                style={styles.cancelModalBtn}
                onPress={() => setModalVisible(false)}
                disabled={submitting}
              >
                <Text style={styles.cancelModalBtnText}>Hủy</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ busy: submitting, disabled: actionsDisabled || !reason.trim() || targetRole === selectedUser?.role }}
                style={styles.confirmModalBtn}
                onPress={() => void handleSaveRole()}
                disabled={actionsDisabled || !reason.trim() || targetRole === selectedUser?.role}
              >
                <Text style={styles.confirmModalBtnText}>
                  {submitting ? 'Đang lưu…' : 'Xác nhận thay đổi'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  stack: { flexDirection: 'column' },
  accountList: { padding: 16 },
  accountCard: { gap: 8, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#E5E7EB', minWidth: 0 },
  accountDetails: { gap: 4, marginVertical: 4 },
  accountActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pageControls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  pageAction: { color: '#4648D4', fontWeight: '600', paddingVertical: 12, minHeight: 48 },
  pageActionDisabled: { opacity: 0.55 },
  errorText: { color: '#B91C1C' },
  scroll: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  content: {
    padding: 24,
    gap: 20,
    maxWidth: 1440,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 16,
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: '#111827',
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 4,
  },

  filterBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 16,
  },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    maxWidth: '100%',
    backgroundColor: '#E5E7EB',
    padding: 3,
    borderRadius: 8,
    gap: 4,
  },
  tabButton: {
    minHeight: 48,
    justifyContent: 'center',
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 6,
  },
  tabButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  tabText: {
    fontSize: 14,
    color: '#4B5563',
    fontWeight: '500',
  },
  tabTextActive: {
    color: '#111827',
    fontWeight: '700',
  },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 48,
    width: '100%',
    maxWidth: 440,
    minWidth: 0,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#111827',
  },
  tableCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  table: {
    minWidth: 910,
    width: '100%',
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#F9FAFB',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  th: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
    letterSpacing: 0.5,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  td: {
    justifyContent: 'center',
  },
  tableAvatar: {
    minWidth: 40,
    minHeight: 40,
    padding: 4,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableAvatarText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  userNameText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  userEmailText: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  statusActive: {
    backgroundColor: '#DCFCE7',
  },
  statusLocked: {
    backgroundColor: '#FEE2E2',
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  statusActiveText: {
    color: '#15803D',
  },
  statusLockedText: {
    color: '#B91C1C',
  },
  userPhoneText: {
    fontSize: 14,
    color: '#374151',
  },
  actionBtn: {
    minHeight: 48,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  actionBtnText: {
    fontSize: 14,
    flexShrink: 1,
    fontWeight: '600',
    color: '#374151',
  },
  lockBtn: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  unlockBtn: {
    borderColor: '#BBF7D0',
    backgroundColor: '#F0FDF4',
  },

  emptyWrapper: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: '#4B5563',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    gap: 14,
  },
  modalScroll: { width: '100%', maxWidth: 440, flexGrow: 0, flexShrink: 1, backgroundColor: '#FFFFFF', borderRadius: 12 },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#6B7280',
  },
  roleSelectRow: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 4,
  },
  roleSelectOption: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
  },
  roleSelectOptionActive: {
    borderColor: '#4648D4',
    backgroundColor: '#EEF2FF',
  },
  roleSelectText: {
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '600',
    color: '#4B5563',
  },
  roleSelectTextActive: {
    color: '#4648D4',
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginTop: 6,
  },
  reasonInput: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
    color: '#111827',
    minHeight: 70,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 10,
  },
  cancelModalBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cancelModalBtnText: {
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '600',
    color: '#4B5563',
  },
  confirmModalBtn: {
    minHeight: 48,
    justifyContent: 'center',
    flexShrink: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#4648D4',
  },
  confirmModalBtnText: {
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
