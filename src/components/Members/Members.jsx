// components/Members/Members.jsx
import React, { useState, useEffect } from 'react';
import './Members.css';
import memberService from '../../services/memberService';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext.jsx';
import EditMemberModal from './EditMemberModal';
import DeleteMemberModal from './DeleteMemberModal';
import ApprovalModal from './ApprovalModal';
import CancelMembershipModal from './CancelMembershipModal';
import FreezeMembershipModal from './FreezeMembershipModal';
import RenewPackageModal from './RenewPackageModal';

const Members = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { currentUser } = useAuth();
  const { showSuccess, showError } = useNotification();
  
  // Modal states
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [freezeModalOpen, setFreezeModalOpen] = useState(false);
  const [renewModalOpen, setRenewModalOpen] = useState(false);

  // Load members data
  useEffect(() => {
    loadMembers();
  }, []);

  const loadMembers = async () => {
    try {
      setLoading(true);
      setError('');
      const result = await memberService.getAllMembers();
      
      if (result.success) {
        setMembers(result.data);
      } else {
        setError(result.error);
      }
    } catch (err) {
      console.error('Error loading members:', err);
      setError('Üyeler yüklenirken bir hata oluştu');
    } finally {
      setLoading(false);
    }
  };

  // Open approval modal
  const handleOpenApprovalModal = (member) => {
    setSelectedMember(member);
    setShowApprovalModal(true);
  };

  // Approve member with details
  const handleApproveMember = async (memberId, memberName, membershipDetails) => {
    try {
      const result = await memberService.approveMember(memberId, currentUser.uid, membershipDetails);

      if (result.success) {
        // Refresh the members list
        await loadMembers();
        setShowApprovalModal(false);
        setSelectedMember(null);
        showSuccess(`${memberName} başarıyla onaylandı!`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error approving member:', err);
      showError('Üye onaylanırken bir hata oluştu');
    }
  };

  // Reject member
  const handleRejectMember = async (memberId, memberName, reason) => {
    try {
      const result = await memberService.rejectMember(memberId, currentUser.uid, reason);

      if (result.success) {
        // Refresh the members list
        await loadMembers();
        setShowApprovalModal(false);
        setSelectedMember(null);
        showSuccess(`${memberName} reddedildi.`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error rejecting member:', err);
      showError('Üye reddedilirken bir hata oluştu');
    }
  };

  // Open renew package modal
  const handleOpenRenewModal = (member) => {
    setSelectedMember(member);
    setRenewModalOpen(true);
  };

  // Renew member package
  const handleRenewPackage = async (memberId, memberName, packageDetails) => {
    try {
      const result = await memberService.renewPackage(memberId, currentUser.uid, packageDetails);

      if (result.success) {
        // Refresh the members list
        await loadMembers();
        setRenewModalOpen(false);
        setSelectedMember(null);
        showSuccess(`${memberName} paket yenilendi!`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error renewing package:', err);
      showError('Paket yenilenirken bir hata oluştu');
    }
  };

  // Delete member
  const handleDeleteMember = (member) => {
    setSelectedMember(member);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async (memberId, memberName) => {
    try {
      setIsProcessing(true);
      
      // Use soft delete - mark as deleted but keep in Firebase Auth
      const result = await memberService.deleteMember(memberId);

      if (result.success) {
        await loadMembers();
        setDeleteModalOpen(false);
        setSelectedMember(null);
        showSuccess(`${memberName} silindi ve raporlar bölümüne taşındı.`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error deleting member:', err);
      showError('Üye silinirken bir hata oluştu');
    } finally {
      setIsProcessing(false);
    }
  };

  // Edit member
  const handleEditMember = (member) => {
    setSelectedMember(member);
    setEditModalOpen(true);
  };

  const handleSaveEdit = async (formData) => {
    try {
      setIsProcessing(true);
      const result = await memberService.updateMember(selectedMember.id, formData);

      if (result.success) {
        await loadMembers();
        setEditModalOpen(false);
        setSelectedMember(null);
        showSuccess('Üye bilgileri başarıyla güncellendi');
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error updating member:', err);
      showError('Üye güncellenirken bir hata oluştu');
    } finally {
      setIsProcessing(false);
    }
  };

  // Cancel membership
  const handleCancelMembership = (member) => {
    setSelectedMember(member);
    setCancelModalOpen(true);
  };

  const handleConfirmCancel = async (memberId, cancellationData) => {
    try {
      setIsProcessing(true);
      
      const result = await memberService.cancelMembership(memberId, {
        reason: cancellationData.reason,
        refundAmount: cancellationData.refundAmount,
        cancelledBy: currentUser.uid
      });

      if (result.success) {
        await loadMembers();
        setCancelModalOpen(false);
        setSelectedMember(null);
        showSuccess(`${cancellationData.memberName} üyeliği iptal edildi. İade tutarı: ₺${cancellationData.refundAmount}`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error cancelling membership:', err);
      showError('Üyelik iptal edilirken bir hata oluştu');
    } finally {
      setIsProcessing(false);
    }
  };

  // Freeze membership
  const handleFreezeMembership = (member) => {
    setSelectedMember(member);
    setFreezeModalOpen(true);
  };

  const handleConfirmFreeze = async (memberId, freezeData) => {
    try {
      setIsProcessing(true);
      
      const result = await memberService.freezeMembership(memberId, {
        reason: freezeData.reason,
        freezeEndDate: freezeData.freezeEndDate,
        frozenBy: currentUser.uid
      });

      if (result.success) {
        await loadMembers();
        setFreezeModalOpen(false);
        setSelectedMember(null);
        const endDate = new Date(freezeData.freezeEndDate).toLocaleDateString('tr-TR');
        showSuccess(`${freezeData.memberName} üyeliği ${endDate} tarihine kadar donduruldu.`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error freezing membership:', err);
      showError('Üyelik dondurulurken bir hata oluştu');
    } finally {
      setIsProcessing(false);
    }
  };

  // Reactivate cancelled membership
  const handleReactivateMembership = async (member) => {
    if (!window.confirm(`${member.displayName || `${member.firstName} ${member.lastName}`} adlı üyenin üyeliğini yeniden aktifleştirmek istediğinizden emin misiniz?`)) {
      return;
    }

    try {
      setIsProcessing(true);
      
      const result = await memberService.reactivateMembership(member.id, currentUser.uid);

      if (result.success) {
        await loadMembers();
        showSuccess(`${member.displayName || `${member.firstName} ${member.lastName}`} üyeliği yeniden aktifleştirildi.`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error reactivating membership:', err);
      showError('Üyelik aktifleştirilirken bir hata oluştu');
    } finally {
      setIsProcessing(false);
    }
  };

  // Unfreeze membership
  const handleUnfreezeMembership = async (member) => {
    if (!window.confirm(`${member.displayName || `${member.firstName} ${member.lastName}`} adlı üyenin üyelik dondurmasını kaldırmak istediğinizden emin misiniz?`)) {
      return;
    }

    try {
      setIsProcessing(true);
      
      const result = await memberService.unfreezeMembership(member.id, currentUser.uid);

      if (result.success) {
        await loadMembers();
        showSuccess(`${member.displayName || `${member.firstName} ${member.lastName}`} üyelik dondurması kaldırıldı.`);
      } else {
        showError(`Hata: ${result.error}`);
      }
    } catch (err) {
      console.error('Error unfreezing membership:', err);
      showError('Üyelik dondurma kaldırılırken bir hata oluştu');
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredMembers = members.filter(member => {
    // First, filter out permanently deleted members
    if (member.status === 'permanently_deleted') {
      return false;
    }
    
    // Debug: Log member status to understand the data structure
    if (members.length > 0 && filterStatus !== 'all') {
      console.log('Member status debug:', {
        name: member.displayName || `${member.firstName} ${member.lastName}`,
        status: member.status,
        membershipStatus: member.membershipStatus,
        filterStatus
      });
    }
    
    const matchesSearch = member.displayName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          member.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          `${member.firstName || ''} ${member.lastName || ''}`.toLowerCase().includes(searchTerm.toLowerCase());
    
    let matchesStatus = true;
    if (filterStatus === 'pending') {
      matchesStatus = member.status === 'pending';
    } else if (filterStatus === 'active') {
      // More flexible active status check
      matchesStatus = member.status === 'approved' || 
                      member.membershipStatus === 'active' ||
                      (!member.status && member.membershipStatus !== 'inactive' && member.membershipStatus !== 'cancelled');
    } else if (filterStatus === 'inactive') {
      matchesStatus = member.membershipStatus === 'inactive' || 
                      member.membershipStatus === 'cancelled' ||
                      member.status === 'rejected';
    }
    
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="members-page">
      <div className="members-header">
        <div className="header-left">
          <h1 className="page-title">Üye Yönetimi</h1>
          <p className="page-subtitle">
            Toplam {members.filter(m => m.status !== 'permanently_deleted').length} üye
            {filterStatus !== 'all' && ` • ${filteredMembers.length} ${
              filterStatus === 'pending' ? 'bekleyen' : 
              filterStatus === 'active' ? 'aktif' : 'pasif'
            } üye`}
          </p>
        </div>
      </div>

      <div className="members-controls">
        <div className="search-box">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8"/>
            <path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            type="text"
            placeholder="Üye ara..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="filter-tabs">
          <button
            className={`filter-tab ${filterStatus === 'all' ? 'active' : ''}`}
            onClick={() => setFilterStatus('all')}
          >
            Tümü
          </button>
          <button
            className={`filter-tab ${filterStatus === 'pending' ? 'active' : ''}`}
            onClick={() => setFilterStatus('pending')}
          >
            Bekleyenler
          </button>
          <button
            className={`filter-tab ${filterStatus === 'active' ? 'active' : ''}`}
            onClick={() => setFilterStatus('active')}
          >
            Aktif
          </button>
          <button
            className={`filter-tab ${filterStatus === 'inactive' ? 'active' : ''}`}
            onClick={() => setFilterStatus('inactive')}
          >
            Pasif
          </button>
        </div>
      </div>

      {loading && (
        <div className="loading-container">
          <div className="loading-header">
            <div className="loading-skeleton skeleton-header"></div>
            <div className="loading-skeleton skeleton-subtitle"></div>
          </div>
          
          <div className="loading-controls">
            <div className="loading-skeleton skeleton-search"></div>
            <div className="loading-skeleton skeleton-filter"></div>
          </div>

          <div className="loading-table">
            <div className="loading-table-header">
              {Array.from({ length: 7 }).map((_, index) => (
                <div key={index} className="loading-skeleton skeleton-th"></div>
              ))}
            </div>
            
            <div className="loading-table-body">
              {Array.from({ length: 5 }).map((_, rowIndex) => (
                <div key={rowIndex} className="loading-table-row">
                  <div className="loading-skeleton skeleton-avatar"></div>
                  <div className="loading-skeleton skeleton-contact"></div>
                  <div className="loading-skeleton skeleton-badge"></div>
                  <div className="loading-skeleton skeleton-date"></div>
                  <div className="loading-skeleton skeleton-number"></div>
                  <div className="loading-skeleton skeleton-status"></div>
                  <div className="loading-skeleton skeleton-actions"></div>
                </div>
              ))}
            </div>
          </div>

          <div className="loading-overlay">
            <div className="loading-spinner-modern">
              <div className="spinner-dot spinner-dot-1"></div>
              <div className="spinner-dot spinner-dot-2"></div>
              <div className="spinner-dot spinner-dot-3"></div>
            </div>
            <p className="loading-text">Üyeler yükleniyor...</p>
          </div>
        </div>
      )}

      {error && (
        <div className="error-state">
          <div className="error-icon">⚠️</div>
          <p>{error}</p>
          <button onClick={loadMembers} className="retry-btn">Tekrar Dene</button>
        </div>
      )}

      {!loading && !error && (
        <div className="members-table-wrapper">
          <div className="members-table-container">
            {filteredMembers.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">👥</div>
                <h3 className="empty-title">Henüz üye bulunmuyor</h3>
                <p className="empty-text">
                  {searchTerm ? 'Arama kriterlerinize uygun üye bulunamadı.' : 'İlk üyeniz mobil uygulamadan kayıt olduğunda burada görünecek.'}
                </p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="members-table">
                  <thead>
                    <tr>
                      <th>Üye Adı</th>
                      <th>İletişim</th>
                      <th>Üyelik Tipi</th>
                      <th>Paket Bitiş Tarihi</th>
                      <th>Kalan Ders</th>
                      <th>Durum</th>
                      <th>İşlemler</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.map((member) => (
                      <tr key={member.id} className={member.status === 'pending' ? 'pending-row' : ''}>
                        <td data-label="Üye Adı">
                          <div className="member-name">
                            <div className="member-avatar">
                              {member.displayName ? member.displayName.split(' ').map(n => n[0]).join('') : 'ÜY'}
                            </div>
                            <span>{member.displayName || `${member.firstName} ${member.lastName}`}</span>
                          </div>
                        </td>
                        <td data-label="İletişim">
                          <div className="member-contact">
                            <span className="email">{member.email}</span>
                            <span className="phone">{member.phone}</span>
                          </div>
                        </td>
                        <td data-label="Üyelik Tipi">
                          <div className="membership-type-container">
                            <span className={`membership-type-badge ${member.membershipType || 'basic'}`}>
                              {member.packageName || 
                               (member.membershipType === 'premium' ? '⭐ Premium' : 
                                member.membershipType === 'unlimited' ? '♾️ Sınırsız' : 
                                '🎯 Temel')}
                            </span>
                          </div>
                        </td>
                        <td data-label="Paket Bitiş Tarihi">
                          {(() => {
                            const expiryDate = member.packageExpiryDate || member.packageInfo?.expiryDate;
                            if (!expiryDate) return '-';
                            
                            const expiryDateObj = new Date(expiryDate);
                            const now = new Date();
                            const isExpired = expiryDateObj < now;
                            const daysRemaining = Math.ceil((expiryDateObj - now) / (1000 * 60 * 60 * 24));
                            
                            return (
                              <span className={
                                isExpired ? 'expiry-expired' :
                                daysRemaining <= 7 ? 'expiry-warning' :
                                'expiry-active'
                              }>
                                {expiryDateObj.toLocaleDateString('tr-TR')}
                              </span>
                            );
                          })()}
                        </td>
                        <td data-label="Kalan Ders">
                          <div className="remaining-classes">
                            <span className={member.remainingClasses < 5 ? 'low' : ''}>
                              {member.remainingClasses === 999 ? 'Sınırsız' : 
                               member.remainingClasses === 0 ? '0' : 
                               member.remainingClasses || 0}
                            </span>
                          </div>
                        </td>
                        <td data-label="Durum">
                          <div className="status-container">
                            <span className={`status-badge ${member.membershipStatus || member.status}`}>
                              {member.status === 'pending' ? 'Bekliyor' :
                               member.membershipStatus === 'cancelled' ? 'İptal Edildi' :
                               member.membershipStatus === 'frozen' ? 'Donduruldu' :
                               member.status === 'rejected' ? 'Reddedildi' :
                               member.status === 'approved' || member.membershipStatus === 'active' ? 'Onaylandı' : 'Onaylandı'}
                            </span>
                          </div>
                        </td>
                        <td data-label="İşlemler">
                          <div className="action-buttons">
                            {member.status === 'pending' ? (
                              <>
                                <button 
                                  className="action-btn approve-btn" 
                                  title="Onayla"
                                  onClick={() => handleOpenApprovalModal(member)}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M20 6L9 17l-5-5"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn reject-btn" 
                                  title="Reddet"
                                  onClick={() => {
                                    if (window.confirm(`${member.displayName || `${member.firstName} ${member.lastName}`} adlı üyeyi reddetmek istediğinizden emin misiniz?`)) {
                                      handleRejectMember(member.id, member.displayName || `${member.firstName} ${member.lastName}`, 'Admin tarafından reddedildi');
                                    }
                                  }}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <circle cx="12" cy="12" r="10"/>
                                    <line x1="15" y1="9" x2="9" y2="15"/>
                                    <line x1="9" y1="9" x2="15" y2="15"/>
                                  </svg>
                                </button>
                              </>
                            ) : member.membershipStatus === 'cancelled' ? (
                              <>
                                <button 
                                  className="action-btn reactivate-btn" 
                                  title="Üyeliği Yeniden Aktifleştir"
                                  onClick={() => handleReactivateMembership(member)}
                                  disabled={isProcessing}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn edit-btn" 
                                  title="Düzenle"
                                  onClick={() => handleEditMember(member)}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn delete-btn" 
                                  title="Sil"
                                  onClick={() => handleDeleteMember(member)}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points="3,6 5,6 21,6"/>
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                                  </svg>
                                </button>
                              </>
                            ) : member.membershipStatus === 'frozen' ? (
                              <>
                                <button 
                                  className="action-btn unfreeze-btn" 
                                  title="Dondurma Kaldır"
                                  onClick={() => handleUnfreezeMembership(member)}
                                  disabled={isProcessing}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn edit-btn" 
                                  title="Düzenle"
                                  onClick={() => handleEditMember(member)}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn delete-btn" 
                                  title="Sil"
                                  onClick={() => handleDeleteMember(member)}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points="3,6 5,6 21,6"/>
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                                  </svg>
                                </button>
                              </>
                            ) : (
                              <>
                                <button 
                                  className="action-btn renew-btn" 
                                  title="Paketi Yenile"
                                  onClick={() => handleOpenRenewModal(member)}
                                  disabled={isProcessing}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn freeze-btn" 
                                  title="Üyeliği Dondur"
                                  onClick={() => handleFreezeMembership(member)}
                                  disabled={isProcessing}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <line x1="12" y1="2" x2="12" y2="22"/>
                                    <line x1="2" y1="12" x2="22" y2="12"/>
                                    <line x1="5" y1="5" x2="19" y2="19"/>
                                    <line x1="19" y1="5" x2="5" y2="19"/>
                                    <circle cx="12" cy="12" r="3"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn cancel-btn" 
                                  title="Üyeliği İptal Et"
                                  onClick={() => handleCancelMembership(member)}
                                  disabled={isProcessing}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <circle cx="12" cy="12" r="10"/>
                                    <path d="m15 9-6 6"/>
                                    <path d="m9 9 6 6"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn edit-btn" 
                                  title="Düzenle"
                                  onClick={() => handleEditMember(member)}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                                  </svg>
                                </button>
                                <button 
                                  className="action-btn delete-btn" 
                                  title="Sil"
                                  onClick={() => handleDeleteMember(member)}
                                >
                                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <polyline points="3,6 5,6 21,6"/>
                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                                  </svg>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Approval Modal */}
      {showApprovalModal && selectedMember && (
        <ApprovalModal
          member={selectedMember}
          onApprove={handleApproveMember}
          onReject={handleRejectMember}
          onClose={() => {
            setShowApprovalModal(false);
            setSelectedMember(null);
          }}
        />
      )}

      {/* Edit Member Modal */}
      <EditMemberModal
        isOpen={editModalOpen}
        onClose={() => {
          setEditModalOpen(false);
          setSelectedMember(null);
        }}
        member={selectedMember}
        onSave={handleSaveEdit}
        isLoading={isProcessing}
      />

      {/* Delete Member Modal */}
      <DeleteMemberModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setSelectedMember(null);
        }}
        member={selectedMember}
        onConfirm={handleConfirmDelete}
        isLoading={isProcessing}
      />

      {/* Cancel Membership Modal */}
      <CancelMembershipModal
        isOpen={cancelModalOpen}
        onClose={() => {
          setCancelModalOpen(false);
          setSelectedMember(null);
        }}
        member={selectedMember}
        onConfirm={handleConfirmCancel}
        isLoading={isProcessing}
      />

      {/* Freeze Membership Modal */}
      <FreezeMembershipModal
        isOpen={freezeModalOpen}
        onClose={() => {
          setFreezeModalOpen(false);
          setSelectedMember(null);
        }}
        member={selectedMember}
        onConfirm={handleConfirmFreeze}
        isLoading={isProcessing}
      />

      {/* Renew Package Modal */}
      {renewModalOpen && selectedMember && (
        <RenewPackageModal
          member={selectedMember}
          onRenew={handleRenewPackage}
          onClose={() => {
            setRenewModalOpen(false);
            setSelectedMember(null);
          }}
        />
      )}
    </div>
  );
};

export default Members;
