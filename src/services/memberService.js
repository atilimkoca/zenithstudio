// Member service for gym customer management
import { 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  deleteDoc, 
  collection, 
  getDocs, 
  query, 
  where, 
  orderBy, 
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';

class MemberService {
  constructor() {
    this.membersCollection = 'members';
  }

  // Register a new member (gym customer)
  async registerMember(memberData) {
    try {
      const {
        firstName,
        lastName,
        email,
        phone,
        birthDate,
        gender,
        membershipType = 'basic',
        emergencyContact = {}
      } = memberData;

      const memberId = `member_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      const memberDocData = {
        id: memberId,
        firstName,
        lastName,
        email,
        phone,
        birthDate: birthDate || null,
        gender,
        displayName: `${firstName} ${lastName}`,
        membershipType,
        emergencyContact,
        status: 'pending', // New members start as pending
        membershipStatus: 'inactive', // Inactive until approved
        joinDate: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        approvedAt: null,
        approvedBy: null,
        lastVisit: null,
        remainingClasses: 0,
        totalVisits: 0,
        // Member specific fields
        memberProfile: {
          medicalConditions: [],
          fitnessGoals: [],
          preferences: {},
          notes: ''
        }
      };

      await setDoc(doc(db, this.membersCollection, memberId), memberDocData);


      return {
        success: true,
        data: memberDocData
      };
    } catch (error) {
      console.error('❌ Error registering member:', error);
      return {
        success: false,
        error: 'Üye kaydı sırasında bir hata oluştu'
      };
    }
  }

  // Get all members with optional filtering
  async getAllMembers(filters = {}) {
    try {
      // First, automatically check and reset expired packages
      await this.autoCheckExpiredPackages();

      const membersCollection = collection(db, this.membersCollection);
      // Simplify query to avoid index requirements
      const querySnapshot = await getDocs(membersCollection);
      const members = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        // Convert Firestore timestamp to readable date
        createdAt: doc.data().createdAt?.toDate?.()?.toISOString() || doc.data().createdAt,
        updatedAt: doc.data().updatedAt?.toDate?.()?.toISOString() || doc.data().updatedAt
      }));

      // Also get users with role 'customer' from users collection
      const usersCollection = collection(db, 'users');
      // Remove orderBy to avoid composite index requirement
      const customerQuery = query(usersCollection, where('role', '==', 'customer'));
      const customerSnapshot = await getDocs(customerQuery);
      
      const customerUsers = customerSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        // Normalize customer data to match member structure
        membershipType: doc.data().membershipType || 'basic',
        status: doc.data().status === 'active' ? 'approved' : doc.data().status || 'pending',
        membershipStatus: doc.data().status || 'inactive',
        remainingClasses: doc.data().remainingClasses || 0,
        totalVisits: doc.data().totalVisits || 0,
        lastVisit: doc.data().lastVisit || null,
        joinDate: doc.data().joinDate || doc.data().createdAt,
        createdAt: doc.data().createdAt,
        updatedAt: doc.data().updatedAt
      }));

      // Combine both arrays
      const allMembers = [...members, ...customerUsers];
      
      // Apply filters if provided (client-side filtering)
      let filteredMembers = allMembers;
      if (filters.status) {
        filteredMembers = allMembers.filter(member => member.status === filters.status);
      }
      
      // Sort by creation date (client-side sorting)
      filteredMembers.sort((a, b) => {
        const dateA = new Date(a.createdAt || a.joinDate);
        const dateB = new Date(b.createdAt || b.joinDate);
        return dateB - dateA;
      });

      return {
        success: true,
        data: filteredMembers
      };
    } catch (error) {
      console.error('❌ Error getting members:', error);
      return {
        success: false,
        error: 'Üyeler alınamadı'
      };
    }
  }

  // Get pending members (for admin approval)
  async getPendingMembers() {
    try {
      const membersCollection = collection(db, this.membersCollection);
      const q = query(
        membersCollection, 
        where('status', '==', 'pending'),
        orderBy('createdAt', 'desc')
      );

      const querySnapshot = await getDocs(q);
      const pendingMembers = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate?.()?.toISOString() || doc.data().createdAt,
        updatedAt: doc.data().updatedAt?.toDate?.()?.toISOString() || doc.data().updatedAt
      }));

      return {
        success: true,
        data: pendingMembers
      };
    } catch (error) {
      console.error('❌ Error getting pending members:', error);
      return {
        success: false,
        error: 'Bekleyen üyeler alınamadı'
      };
    }
  }

  // Approve a member
  async approveMember(memberId, approvedBy, membershipDetails = {}) {
    try {
      // Check if it's in members collection first
      const memberRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberRef);
      
      if (memberDoc.exists()) {
        // It's in members collection
        const approvalDate = new Date();
        const packageExpiryDate = new Date(approvalDate);
        packageExpiryDate.setMonth(packageExpiryDate.getMonth() + 1); // 1 month from approval

        // Determine remaining classes and package name
        let remainingClasses = 0;
        let packageName = 'Standart Paket';
        
        // PRIORITY 1: If packageId is provided, fetch actual package details from database
        if (membershipDetails.packageId) {
          try {
            const packageRef = doc(db, 'packages', membershipDetails.packageId);
            const packageDoc = await getDoc(packageRef);
            
            if (packageDoc.exists()) {
              const packageData = packageDoc.data();
              packageName = packageData.name || 'Standart Paket';
              // Try different field names for lesson count
              remainingClasses = packageData.lessonCount || packageData.lessons || packageData.classes || packageData.sessionCount || membershipDetails.remainingClasses || 8;
            } else {
              console.warn('Package not found, using provided details');
              remainingClasses = membershipDetails.remainingClasses || 8;
            }
          } catch (error) {
            console.error('Error fetching package details:', error);
            remainingClasses = membershipDetails.remainingClasses || 8;
          }
        }
        // PRIORITY 2: Use remainingClasses if provided
        else if (membershipDetails.remainingClasses) {
          remainingClasses = membershipDetails.remainingClasses;
        }
        // PRIORITY 3: Fall back to membershipType
        else if (membershipDetails.membershipType) {
          const classLimits = {
            'basic': 8,
            'premium': 16,
            'unlimited': 999
          };
          remainingClasses = classLimits[membershipDetails.membershipType] || 8;
          
          // Set package name based on type
          const packageNames = {
            'basic': 'Temel Paket (8 Ders)',
            'premium': 'Premium Paket (16 Ders)',
            'unlimited': 'Sınırsız Paket'
          };
          packageName = packageNames[membershipDetails.membershipType] || 'Standart Paket';
        }
        // PRIORITY 4: Default fallback
        else {
          remainingClasses = 8;
        }

        const updateData = {
          status: 'approved',
          membershipStatus: 'active',
          isActive: true,
          approvedAt: approvalDate.toISOString(),
          approvedBy: approvedBy,
          updatedAt: serverTimestamp(),
          packageStartDate: approvalDate.toISOString(),
          packageExpiryDate: packageExpiryDate.toISOString(),
          remainingClasses: remainingClasses,
          lessonCredits: remainingClasses, // For mobile app compatibility
          // Add packageInfo object for mobile app compatibility
          packageInfo: {
            packageId: membershipDetails.packageId || `pkg_${Date.now()}`,
            packageName: packageName,
            lessonCount: remainingClasses,
            assignedAt: approvalDate.toISOString(),
            expiryDate: packageExpiryDate.toISOString()
          },
          ...membershipDetails
        };

        await updateDoc(memberRef, updateData);
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        const approvalDate = new Date();
        const packageExpiryDate = new Date(approvalDate);
        packageExpiryDate.setMonth(packageExpiryDate.getMonth() + 1); // 1 month from approval

        // Determine remaining classes and package name
        let remainingClasses = 0;
        let packageName = 'Standart Paket';
        
        // PRIORITY 1: If packageId is provided, fetch actual package details from database
        if (membershipDetails.packageId) {
          try {
            const packageRef = doc(db, 'packages', membershipDetails.packageId);
            const packageDoc = await getDoc(packageRef);
            
            if (packageDoc.exists()) {
              const packageData = packageDoc.data();
              packageName = packageData.name || 'Standart Paket';
              // Try different field names for lesson count
              remainingClasses = packageData.lessonCount || packageData.lessons || packageData.classes || packageData.sessionCount || membershipDetails.remainingClasses || 8;
            } else {
              console.warn('Package not found, using provided details');
              remainingClasses = membershipDetails.remainingClasses || 8;
            }
          } catch (error) {
            console.error('Error fetching package details:', error);
            remainingClasses = membershipDetails.remainingClasses || 8;
          }
        }
        // PRIORITY 2: Use remainingClasses if provided
        else if (membershipDetails.remainingClasses) {
          remainingClasses = membershipDetails.remainingClasses;
        }
        // PRIORITY 3: Fall back to membershipType
        else if (membershipDetails.membershipType) {
          const classLimits = {
            'basic': 8,
            'premium': 16,
            'unlimited': 999
          };
          remainingClasses = classLimits[membershipDetails.membershipType] || 8;
          
          // Set package name based on type
          const packageNames = {
            'basic': 'Temel Paket (8 Ders)',
            'premium': 'Premium Paket (16 Ders)',
            'unlimited': 'Sınırsız Paket'
          };
          packageName = packageNames[membershipDetails.membershipType] || 'Standart Paket';
        }
        // PRIORITY 4: Default fallback
        else {
          remainingClasses = 8;
        }

        const updateData = {
          status: 'approved',
          membershipStatus: 'active',
          isActive: true,
          approvedAt: approvalDate.toISOString(),
          approvedBy: approvedBy,
          updatedAt: new Date().toISOString(),
          packageStartDate: approvalDate.toISOString(),
          packageExpiryDate: packageExpiryDate.toISOString(),
          remainingClasses: remainingClasses,
          lessonCredits: remainingClasses, // For mobile app compatibility
          // Add packageInfo object for mobile app compatibility
          packageInfo: {
            packageId: membershipDetails.packageId || `pkg_${Date.now()}`,
            packageName: packageName,
            lessonCount: remainingClasses,
            assignedAt: approvalDate.toISOString(),
            expiryDate: packageExpiryDate.toISOString()
          },
          ...membershipDetails
        };

        await updateDoc(userRef, updateData);
      }


      return {
        success: true,
        data: { status: 'approved' }
      };
    } catch (error) {
      console.error('❌ Error approving member:', error);
      return {
        success: false,
        error: 'Üye onaylanamadı'
      };
    }
  }

  // Renew member package
  async renewPackage(memberId, renewedBy, packageDetails = {}) {
    try {
      // Check if it's in members collection first
      const memberRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberRef);
      
      const renewalDate = new Date();
      const packageExpiryDate = new Date(renewalDate);
      packageExpiryDate.setMonth(packageExpiryDate.getMonth() + 1); // 1 month from renewal

      // Determine remaining classes based on package details
      let remainingClasses = 0;
      let packageName = 'Yenilenen Paket';
      
      if (packageDetails.remainingClasses) {
        remainingClasses = packageDetails.remainingClasses;
      } else if (packageDetails.membershipType) {
        const classLimits = {
          'basic': 8,
          'premium': 16,
          'unlimited': 999
        };
        remainingClasses = classLimits[packageDetails.membershipType] || 8;
        
        // Set package name based on type
        const packageNames = {
          'basic': 'Temel Paket (8 Ders)',
          'premium': 'Premium Paket (16 Ders)',
          'unlimited': 'Sınırsız Paket'
        };
        packageName = packageNames[packageDetails.membershipType] || 'Yenilenen Paket';
      } else {
        // Default to 8 classes
        remainingClasses = 8;
      }

      const updateData = {
        packageStartDate: renewalDate.toISOString(),
        packageExpiryDate: packageExpiryDate.toISOString(),
        updatedAt: serverTimestamp(),
        lastPackageRenewal: renewalDate.toISOString(),
        renewedBy: renewedBy,
        remainingClasses: remainingClasses,
        lessonCredits: remainingClasses, // For mobile app compatibility
        // Add/update packageInfo object for mobile app compatibility
        packageInfo: {
          packageId: packageDetails.packageId || `pkg_${Date.now()}`,
          packageName: packageName,
          lessonCount: remainingClasses,
          assignedAt: renewalDate.toISOString(),
          expiryDate: packageExpiryDate.toISOString(),
          renewedBy: renewedBy
        },
        ...packageDetails
      };

      if (memberDoc.exists()) {
        // It's in members collection
        await updateDoc(memberRef, updateData);
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        updateData.updatedAt = new Date().toISOString();
        await updateDoc(userRef, updateData);
      }

      return {
        success: true,
        data: { packageRenewed: true }
      };
    } catch (error) {
      console.error('❌ Error renewing package:', error);
      return {
        success: false,
        error: 'Paket yenilenemedi'
      };
    }
  }

  // Reject a member
  async rejectMember(memberId, rejectedBy, reason = '') {
    try {
      // Check if it's in members collection first
      const memberRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberRef);
      
      if (memberDoc.exists()) {
        // It's in members collection
        const updateData = {
          status: 'rejected',
          membershipStatus: 'inactive',
          rejectedAt: new Date().toISOString(),
          rejectedBy: rejectedBy,
          rejectionReason: reason,
          updatedAt: serverTimestamp()
        };

        await updateDoc(memberRef, updateData);
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        const updateData = {
          status: 'rejected',
          membershipStatus: 'inactive',
          rejectedAt: new Date().toISOString(),
          rejectedBy: rejectedBy,
          rejectionReason: reason,
          updatedAt: new Date().toISOString()
        };

        await updateDoc(userRef, updateData);
      }


      return {
        success: true,
        data: { status: 'rejected' }
      };
    } catch (error) {
      console.error('❌ Error rejecting member:', error);
      return {
        success: false,
        error: 'Üye reddedilemedi'
      };
    }
  }

  // Update member information
  async updateMember(memberId, updateData) {
    try {
      // Check if it's in members collection first
      const memberRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberRef);
      
      if (memberDoc.exists()) {
        // It's in members collection
        await updateDoc(memberRef, {
          ...updateData,
          displayName: updateData.firstName && updateData.lastName ? 
            `${updateData.firstName} ${updateData.lastName}` : undefined,
          updatedAt: serverTimestamp()
        });
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        await updateDoc(userRef, {
          ...updateData,
          displayName: updateData.firstName && updateData.lastName ? 
            `${updateData.firstName} ${updateData.lastName}` : undefined,
          updatedAt: new Date().toISOString()
        });
      }


      return {
        success: true
      };
    } catch (error) {
      console.error('❌ Error updating member:', error);
      return {
        success: false,
        error: 'Üye güncellenemedi'
      };
    }
  }

  // Get member by ID
  async getMemberById(memberId) {
    try {
      // First try members collection
      const memberDoc = await getDoc(doc(db, this.membersCollection, memberId));
      
      if (memberDoc.exists()) {
        const data = memberDoc.data();
        return {
          success: true,
          data: {
            id: memberDoc.id,
            ...data,
            createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt,
            updatedAt: data.updatedAt?.toDate?.()?.toISOString() || data.updatedAt
          }
        };
      }

      // If not found in members collection, try users collection
      const userDoc = await getDoc(doc(db, 'users', memberId));
      
      if (userDoc.exists()) {
        const userData = userDoc.data();
        
        // Normalize user data to match member structure
        return {
          success: true,
          data: {
            id: userDoc.id,
            ...userData,
            // Ensure displayName exists
            displayName: userData.displayName || `${userData.firstName || ''} ${userData.lastName || ''}`.trim() || userData.email,
            // Normalize membership fields
            membershipType: userData.membershipType || 'basic',
            membershipStatus: userData.status || 'active',
            status: userData.status === 'approved' || userData.status === 'active' ? 'approved' : userData.status || 'pending',
            createdAt: userData.createdAt?.toDate?.()?.toISOString() || userData.createdAt,
            updatedAt: userData.updatedAt?.toDate?.()?.toISOString() || userData.updatedAt
          }
        };
      }

      // Not found in either collection
      return {
        success: false,
        error: 'Üye bulunamadı'
      };
    } catch (error) {
      console.error('❌ Error getting member:', error);
      return {
        success: false,
        error: 'Üye bilgileri alınamadı'
      };
    }
  }

  // Delete member (marks as permanently deleted instead of actual deletion)
  async deleteMember(memberId) {
    try {
      let memberData = null;
      let memberRef = null;
      
      // Check if it's in members collection first
      const memberDocRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberDocRef);
      
      if (memberDoc.exists()) {
        // It's in members collection
        memberData = memberDoc.data();
        memberRef = memberDocRef;
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        memberData = userDoc.data();
        memberRef = userRef;
      }

      // Instead of deleting, mark as permanently deleted
      const deleteData = {
        status: 'permanently_deleted',
        membershipStatus: 'deleted',
        deletedAt: new Date().toISOString(),
        deletedBy: 'admin', // You can pass this as a parameter if needed
        deletionReason: 'Admin panel deletion',
        // Keep original data for audit purposes
        originalData: memberData,
        // Disable login
        loginDisabled: true,
        updatedAt: serverTimestamp()
      };

      await updateDoc(memberRef, deleteData);
      

      return {
        success: true,
        data: { 
          status: 'permanently_deleted',
          message: 'Üye kalıcı olarak silindi ve giriş yapması engellendi'
        }
      };
    } catch (error) {
      console.error('❌ Error deleting member:', error);
      return {
        success: false,
        error: 'Üye silinemedi'
      };
    }
  }

  // Hard delete member (permanent deletion from database - use with caution)
  async hardDeleteMember(memberId) {
    try {
      // Check if it's in members collection first
      const memberRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberRef);
      
      if (memberDoc.exists()) {
        // It's in members collection
        await deleteDoc(memberRef);
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        await deleteDoc(userRef);
      }
      

      return {
        success: true
      };
    } catch (error) {
      console.error('❌ Error hard deleting member:', error);
      return {
        success: false,
        error: 'Üye silinemedi'
      };
    }
  }

  // Get member statistics
  async getMemberStatistics() {
    try {
      const membersCollection = collection(db, this.membersCollection);
      const querySnapshot = await getDocs(membersCollection);
      const members = querySnapshot.docs.map(doc => doc.data());

      const stats = {
        total: members.length,
        pending: members.filter(m => m.status === 'pending').length,
        approved: members.filter(m => m.status === 'approved').length,
        rejected: members.filter(m => m.status === 'rejected').length,
        active: members.filter(m => m.membershipStatus === 'active').length,
        inactive: members.filter(m => m.membershipStatus === 'inactive').length,
        membershipTypes: {
          basic: members.filter(m => m.membershipType === 'basic').length,
          premium: members.filter(m => m.membershipType === 'premium').length,
          unlimited: members.filter(m => m.membershipType === 'unlimited').length
        },
        genderBreakdown: {
          male: members.filter(m => m.gender === 'male').length,
          female: members.filter(m => m.gender === 'female').length,
          other: members.filter(m => m.gender === 'other').length
        }
      };

      return {
        success: true,
        data: stats
      };
    } catch (error) {
      console.error('❌ Error getting member statistics:', error);
      return {
        success: false,
        error: 'Üye istatistikleri alınamadı'
      };
    }
  }

  // Record member visit
  async recordVisit(memberId) {
    try {
      let memberData = null;
      let memberRef = null;
      
      // Check if it's in members collection first
      const memberDocRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberDocRef);
      
      if (memberDoc.exists()) {
        // It's in members collection
        memberData = memberDoc.data();
        memberRef = memberDocRef;
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        memberData = userDoc.data();
        memberRef = userRef;
      }

      const newRemainingClasses = Math.max(0, (memberData.remainingClasses || 0) - 1);

      await updateDoc(memberRef, {
        lastVisit: new Date().toISOString(),
        totalVisits: (memberData.totalVisits || 0) + 1,
        remainingClasses: memberData.membershipType === 'unlimited' ? 999 : newRemainingClasses,
        updatedAt: serverTimestamp()
      });


      return {
        success: true,
        remainingClasses: memberData.membershipType === 'unlimited' ? 999 : newRemainingClasses
      };
    } catch (error) {
      console.error('❌ Error recording visit:', error);
      return {
        success: false,
        error: 'Ziyaret kaydedilemedi'
      };
    }
  }

  // Cancel membership with refund
  async cancelMembership(memberId, cancellationData) {
    try {
      const { reason, refundAmount, cancelledBy } = cancellationData;
      
      let memberData = null;
      let memberRef = null;
      
      // Check if it's in members collection first
      const memberDocRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberDocRef);
      
      if (memberDoc.exists()) {
        memberData = memberDoc.data();
        memberRef = memberDocRef;
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        memberData = userDoc.data();
        memberRef = userRef;
      }

      // Cancel membership
      const cancelData = {
        membershipStatus: 'cancelled',
        status: 'cancelled',
        cancellationDate: new Date().toISOString(),
        cancellationReason: reason,
        refundAmount: refundAmount || 0,
        cancelledBy: cancelledBy || 'admin',
        // Clear remaining classes and credits
        remainingClasses: 0,
        lessonCredits: 0,
        // Clear package information
        packageId: null,
        packageName: null,
        membershipType: null,
        // Keep original data for audit purposes
        originalMembershipData: {
          membershipType: memberData.membershipType || null,
          remainingClasses: memberData.remainingClasses || 0,
          lessonCredits: memberData.lessonCredits || 0,
          packageId: memberData.packageId || null,
          packageName: memberData.packageName || null,
          membershipStatus: memberData.membershipStatus
        },
        updatedAt: serverTimestamp()
      };

      await updateDoc(memberRef, cancelData);
      

      return {
        success: true,
        data: { 
          status: 'cancelled',
          message: 'Üyelik iptal edildi',
          refundAmount
        }
      };
    } catch (error) {
      console.error('❌ Error cancelling membership:', error);
      return {
        success: false,
        error: 'Üyelik iptal edilemedi'
      };
    }
  }

  // Freeze membership
  async freezeMembership(memberId, freezeData) {
    try {
      const { reason, freezeEndDate, frozenBy } = freezeData;
      
      let memberData = null;
      let memberRef = null;
      
      // Check if it's in members collection first
      const memberDocRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberDocRef);
      
      if (memberDoc.exists()) {
        memberData = memberDoc.data();
        memberRef = memberDocRef;
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        memberData = userDoc.data();
        memberRef = userRef;
      }

      // Freeze membership
      const freezeDataObj = {
        membershipStatus: 'frozen',
        status: 'frozen',
        freezeStartDate: new Date().toISOString(),
        freezeEndDate: freezeEndDate,
        freezeReason: reason,
        frozenBy: frozenBy || 'admin',
        // Keep original data for audit purposes - only include defined values
        originalMembershipData: {
          membershipType: memberData.membershipType || 'basic',
          remainingClasses: memberData.remainingClasses || 0,
          membershipStatus: memberData.membershipStatus || memberData.status || 'active'
        },
        updatedAt: serverTimestamp()
      };

      await updateDoc(memberRef, freezeDataObj);
      

      return {
        success: true,
        data: { 
          status: 'frozen',
          message: 'Üyelik donduruldu',
          freezeEndDate
        }
      };
    } catch (error) {
      console.error('❌ Error freezing membership:', error);
      return {
        success: false,
        error: 'Üyelik dondurulamadı'
      };
    }
  }

  // Unfreeze membership
  async unfreezeMembership(memberId, unfrozenBy) {
    try {
      let memberData = null;
      let memberRef = null;
      
      // Check if it's in members collection first
      const memberDocRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberDocRef);
      
      if (memberDoc.exists()) {
        memberData = memberDoc.data();
        memberRef = memberDocRef;
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        memberData = userDoc.data();
        memberRef = userRef;
      }

      if (memberData.membershipStatus !== 'frozen') {
        return {
          success: false,
          error: 'Üyelik zaten dondurulmuş değil'
        };
      }

      // Restore original membership data
      const originalData = memberData.originalMembershipData || {};
      const unfreezeData = {
        membershipStatus: originalData.membershipStatus || 'active',
        status: 'approved',
        unfreezeDate: new Date().toISOString(),
        unfrozenBy: unfrozenBy || 'admin',
        // Remove freeze-related fields
        freezeStartDate: null,
        freezeEndDate: null,
        freezeReason: null,
        frozenBy: null,
        updatedAt: serverTimestamp()
      };

      await updateDoc(memberRef, unfreezeData);
      

      return {
        success: true,
        data: { 
          status: 'active',
          message: 'Üyelik dondurma kaldırıldı'
        }
      };
    } catch (error) {
      console.error('❌ Error unfreezing membership:', error);
      return {
        success: false,
        error: 'Üyelik dondurma kaldırılamadı'
      };
    }
  }

  // Reactivate cancelled membership
  async reactivateMembership(memberId, reactivatedBy) {
    try {
      let memberData = null;
      let memberRef = null;
      
      // Check if it's in members collection first
      const memberDocRef = doc(db, this.membersCollection, memberId);
      const memberDoc = await getDoc(memberDocRef);
      
      if (memberDoc.exists()) {
        memberData = memberDoc.data();
        memberRef = memberDocRef;
      } else {
        // Check if it's a user in users collection
        const userRef = doc(db, 'users', memberId);
        const userDoc = await getDoc(userRef);
        
        if (!userDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }

        memberData = userDoc.data();
        memberRef = userRef;
      }

      if (memberData.membershipStatus !== 'cancelled') {
        return {
          success: false,
          error: 'Üyelik zaten iptal edilmiş değil'
        };
      }

      // Restore original membership data
      const originalData = memberData.originalMembershipData || {};
      const reactivateData = {
        membershipStatus: originalData.membershipStatus || 'active',
        status: 'approved',
        reactivationDate: new Date().toISOString(),
        reactivatedBy: reactivatedBy || 'admin',
        // Remove cancellation-related fields
        cancellationDate: null,
        cancellationReason: null,
        refundAmount: null,
        cancelledBy: null,
        updatedAt: serverTimestamp()
      };

      await updateDoc(memberRef, reactivateData);
      

      return {
        success: true,
        data: { 
          status: 'active',
          message: 'Üyelik yeniden aktifleştirildi'
        }
      };
    } catch (error) {
      console.error('❌ Error reactivating membership:', error);
      return {
        success: false,
        error: 'Üyelik yeniden aktifleştirilemedi'
      };
    }
  }

  // Check for expired packages and reset credits
  async checkAndResetExpiredPackages() {
    try {
      console.log('🔄 Checking for expired packages...');
      
      const today = new Date();
      const expiredMembers = [];
      const processedMembers = [];

      // Check both collections for expired packages
      const [membersSnapshot, usersSnapshot] = await Promise.all([
        getDocs(collection(db, this.membersCollection)),
        getDocs(collection(db, 'users'))
      ]);

      // Process members collection
      for (const doc of membersSnapshot.docs) {
        const memberData = doc.data();
        if (await this.processExpiredMember(doc.id, memberData, today, 'members')) {
          expiredMembers.push({...memberData, id: doc.id});
        }
        processedMembers.push(doc.id);
      }

      // Process users collection (avoid duplicates)
      for (const doc of usersSnapshot.docs) {
        if (!processedMembers.includes(doc.id)) {
          const userData = doc.data();
          if (await this.processExpiredMember(doc.id, userData, today, 'users')) {
            expiredMembers.push({...userData, id: doc.id});
          }
        }
      }

      console.log(`✅ Processed package expiration check. Found ${expiredMembers.length} expired packages`);
      
      return {
        success: true,
        expiredCount: expiredMembers.length,
        expiredMembers: expiredMembers.map(m => ({
          id: m.id,
          name: m.displayName || `${m.firstName} ${m.lastName}`,
          remainingClasses: m.remainingClasses,
          packageExpiryDate: m.packageExpiryDate
        }))
      };
    } catch (error) {
      console.error('❌ Error checking expired packages:', error);
      return {
        success: false,
        error: 'Paket süre dolumu kontrolü sırasında hata oluştu'
      };
    }
  }

  // Silent automatic check for expired packages (no console logs)
  async autoCheckExpiredPackages() {
    try {
      const today = new Date();
      const processedMembers = [];

      // Check both collections for expired packages
      const [membersSnapshot, usersSnapshot] = await Promise.all([
        getDocs(collection(db, this.membersCollection)),
        getDocs(collection(db, 'users'))
      ]);

      // Process members collection
      for (const doc of membersSnapshot.docs) {
        const memberData = doc.data();
        await this.processExpiredMemberSilent(doc.id, memberData, today, 'members');
        processedMembers.push(doc.id);
      }

      // Process users collection (avoid duplicates)
      for (const doc of usersSnapshot.docs) {
        if (!processedMembers.includes(doc.id)) {
          const userData = doc.data();
          await this.processExpiredMemberSilent(doc.id, userData, today, 'users');
        }
      }
    } catch (error) {
      // Silent fail - don't disrupt normal operations
      console.error('Silent package check error:', error);
    }
  }

  // Helper function to process individual member expiration
  async processExpiredMember(memberId, memberData, today, collection) {
    try {
      const packageExpiryDate = memberData.packageExpiryDate ? new Date(memberData.packageExpiryDate) : null;
      const remainingClasses = memberData.remainingClasses || 0;
      
      // Skip unlimited memberships and already expired members
      if (memberData.membershipType === 'unlimited' || remainingClasses === 0) {
        return false;
      }

      // Check if package has expired
      if (packageExpiryDate && packageExpiryDate < today && remainingClasses > 0) {
        console.log(`📋 Resetting credits for expired member: ${memberData.displayName || memberData.firstName}`);
        
        const updateData = {
          remainingClasses: 0,
          packageExpiredAt: today.toISOString(),
          lastPackageResetReason: 'Package expired after 1 month',
          updatedAt: collection === 'members' ? serverTimestamp() : new Date().toISOString()
        };

        const docRef = doc(db, collection, memberId);
        await updateDoc(docRef, updateData);
        
        return true;
      }

      return false;
    } catch (error) {
      console.error(`❌ Error processing member ${memberId}:`, error);
      return false;
    }
  }

  // Silent version for automatic background checks
  async processExpiredMemberSilent(memberId, memberData, today, collection) {
    try {
      const packageExpiryDate = memberData.packageExpiryDate ? new Date(memberData.packageExpiryDate) : null;
      const remainingClasses = memberData.remainingClasses || 0;
      
      // Skip unlimited memberships and already expired members
      if (memberData.membershipType === 'unlimited' || remainingClasses === 0) {
        return false;
      }

      // Check if package has expired
      if (packageExpiryDate && packageExpiryDate < today && remainingClasses > 0) {
        const updateData = {
          remainingClasses: 0,
          packageExpiredAt: today.toISOString(),
          lastPackageResetReason: 'Package expired after 1 month - Auto reset',
          updatedAt: collection === 'members' ? serverTimestamp() : new Date().toISOString()
        };

        const docRef = doc(db, collection, memberId);
        await updateDoc(docRef, updateData);
        
        return true;
      }

      return false;
    } catch {
      // Silent fail
      return false;
    }
  }

  // Manual reset for specific member
  async resetMemberPackageCredits(memberId, resetBy, reason = 'Manual reset - Package expired') {
    try {
      // Try members collection first
      let memberRef = doc(db, this.membersCollection, memberId);
      let memberDoc = await getDoc(memberRef);
      
      if (!memberDoc.exists()) {
        // Try users collection
        memberRef = doc(db, 'users', memberId);
        memberDoc = await getDoc(memberRef);
        
        if (!memberDoc.exists()) {
          return {
            success: false,
            error: 'Üye bulunamadı'
          };
        }
      }

      const memberData = memberDoc.data();
      const updateData = {
        remainingClasses: 0,
        packageExpiredAt: new Date().toISOString(),
        lastPackageResetReason: reason,
        packageResetBy: resetBy,
        updatedAt: memberRef.path.includes('members') ? serverTimestamp() : new Date().toISOString()
      };

      await updateDoc(memberRef, updateData);

      return {
        success: true,
        message: `${memberData.displayName || memberData.firstName} adlı üyenin paket kredileri sıfırlandı`,
        resetData: {
          previousCredits: memberData.remainingClasses || 0,
          resetDate: updateData.packageExpiredAt,
          reason: reason
        }
      };
    } catch (error) {
      console.error('❌ Error resetting member package credits:', error);
      return {
        success: false,
        error: 'Paket kredileri sıfırlanamadı'
      };
    }
  }

  // Get members with packages expiring soon (within X days)
  async getMembersWithExpiringPackages(daysAhead = 7) {
    try {
      const today = new Date();
      const warningDate = new Date(today);
      warningDate.setDate(warningDate.getDate() + daysAhead);
      
      const expiringMembers = [];
      
      const [membersSnapshot, usersSnapshot] = await Promise.all([
        getDocs(collection(db, this.membersCollection)),
        getDocs(collection(db, 'users'))
      ]);

      // Check members collection
      membersSnapshot.forEach((doc) => {
        const memberData = doc.data();
        if (this.isPackageExpiringSoon(memberData, today, warningDate)) {
          expiringMembers.push({
            id: doc.id,
            ...memberData,
            daysUntilExpiry: Math.ceil((new Date(memberData.packageExpiryDate) - today) / (1000 * 60 * 60 * 24))
          });
        }
      });

      // Check users collection
      usersSnapshot.forEach((doc) => {
        const userData = doc.data();
        if (this.isPackageExpiringSoon(userData, today, warningDate)) {
          expiringMembers.push({
            id: doc.id,
            ...userData,
            daysUntilExpiry: Math.ceil((new Date(userData.packageExpiryDate) - today) / (1000 * 60 * 60 * 24))
          });
        }
      });

      return {
        success: true,
        expiringMembers: expiringMembers,
        warningDays: daysAhead
      };
    } catch (error) {
      console.error('❌ Error getting expiring packages:', error);
      return {
        success: false,
        error: 'Süresi dolacak paketler getirilemedi'
      };
    }
  }

  // Helper function to check if package is expiring soon
  isPackageExpiringSoon(memberData, today, warningDate) {
    const packageExpiryDate = memberData.packageExpiryDate ? new Date(memberData.packageExpiryDate) : null;
    const remainingClasses = memberData.remainingClasses || 0;
    
    return packageExpiryDate && 
           packageExpiryDate > today && 
           packageExpiryDate <= warningDate && 
           remainingClasses > 0 &&
           memberData.membershipType !== 'unlimited' &&
           memberData.membershipStatus === 'active';
  }
}

// Export a single instance
export default new MemberService();
