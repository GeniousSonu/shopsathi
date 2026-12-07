import {
  DEFAULT_COIN_RULES,
  ROLE_PRESETS,
  formatBillNumber,
  generateUuidV7,
} from '@shopsathi/shared';
import {
  db,
  type LocalAuthAccount,
  type LocalBill,
  type LocalBillItem,
  type LocalBusiness,
  type LocalCategory,
  type LocalCoinLedger,
  type LocalCustomer,
  type LocalOrganization,
  type LocalPayment,
  type LocalProduct,
  type LocalSession,
  type LocalStockMovement,
  type LocalVariant,
} from '../../lib/db';
import { hashSaltedSecret, randomHex } from '../../lib/crypto';

export const demoRepo = {
  async startDemo(): Promise<LocalSession> {
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();

    const orgId = generateUuidV7(nowMs);
    const userId = generateUuidV7(nowMs + 1);
    const shoeBizId = generateUuidV7(nowMs + 2);
    const nurseryBizId = generateUuidV7(nowMs + 3);
    const jewelBizId = generateUuidV7(nowMs + 4);

    const org: LocalOrganization = {
      id: orgId,
      name: 'Bazaar Demo Group',
      coinRules: { ...DEFAULT_COIN_RULES },
      isDemo: true,
      demoExpiresAt: expiresAt,
      createdAt: now,
      updatedAt: now,
    };

    const businesses: LocalBusiness[] = [
      {
        id: shoeBizId,
        orgId,
        name: 'Station Shoe Store',
        type: 'shoe',
        code: 'DEMSH',
        address: 'Railway Bazaar',
        phone: '+919000000001',
        gstin: null,
        upiId: 'demo@upi',
        receiptFooter: 'Demo receipt',
        printerPaper: 58,
        allowNegativeStock: true,
        roundOffEnabled: true,
        requirePinForRedeem: false,
        coinOverride: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: nurseryBizId,
        orgId,
        name: 'Green Nursery',
        type: 'nursery',
        code: 'DEMNU',
        address: 'Station Road',
        phone: '+919000000001',
        gstin: null,
        upiId: 'demo@upi',
        receiptFooter: 'Demo receipt',
        printerPaper: 58,
        allowNegativeStock: true,
        roundOffEnabled: true,
        requirePinForRedeem: false,
        coinOverride: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: jewelBizId,
        orgId,
        name: 'Roop Jewellery',
        type: 'jewellery',
        code: 'DEMJW',
        address: 'Main Market',
        phone: '+919000000001',
        gstin: null,
        upiId: 'demo@upi',
        receiptFooter: 'Demo receipt',
        printerPaper: 58,
        allowNegativeStock: true,
        roundOffEnabled: true,
        requirePinForRedeem: false,
        coinOverride: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const catShoeId = generateUuidV7(nowMs + 5);
    const catNurseryId = generateUuidV7(nowMs + 6);
    const catJewelId = generateUuidV7(nowMs + 7);
    const categories: LocalCategory[] = [
      { id: catShoeId, businessId: shoeBizId, name: 'Sandals', createdAt: now, updatedAt: now },
      {
        id: catNurseryId,
        businessId: nurseryBizId,
        name: 'Indoor',
        createdAt: now,
        updatedAt: now,
      },
      { id: catJewelId, businessId: jewelBizId, name: 'Earrings', createdAt: now, updatedAt: now },
    ];

    const prod1Id = generateUuidV7(nowMs + 8);
    const prod2Id = generateUuidV7(nowMs + 9);
    const prod3Id = generateUuidV7(nowMs + 10);
    const products: LocalProduct[] = [
      {
        id: prod1Id,
        businessId: shoeBizId,
        categoryId: catShoeId,
        name: 'Bata Comfit Sandal',
        brand: 'Bata',
        imageDataUrl: null,
        quickSell: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: prod2Id,
        businessId: nurseryBizId,
        categoryId: catNurseryId,
        name: 'Money Plant Pot',
        brand: 'Local',
        imageDataUrl: null,
        quickSell: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: prod3Id,
        businessId: jewelBizId,
        categoryId: catJewelId,
        name: 'Gold Plated Jhumka',
        brand: 'Roop',
        imageDataUrl: null,
        quickSell: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const var1Id = generateUuidV7(nowMs + 11);
    const var2Id = generateUuidV7(nowMs + 12);
    const var3Id = generateUuidV7(nowMs + 13);
    const variants: LocalVariant[] = [
      {
        id: var1Id,
        productId: prod1Id,
        businessId: shoeBizId,
        sku: 'DEMO-BAT-7',
        barcode: '8901000000001',
        attributes: { size: '7', color: 'Brown' },
        mrpPaise: 70000,
        pricePaise: 60000,
        minPricePaise: 50000,
        costPaise: 35000,
        reorderLevel: 5,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: var2Id,
        productId: prod2Id,
        businessId: nurseryBizId,
        sku: 'DEMO-PLT-1',
        barcode: '8901000000002',
        attributes: { size: 'Medium' },
        mrpPaise: 25000,
        pricePaise: 20000,
        minPricePaise: 15000,
        costPaise: 9000,
        reorderLevel: 5,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: var3Id,
        productId: prod3Id,
        businessId: jewelBizId,
        sku: 'DEMO-JWL-1',
        barcode: '8901000000003',
        attributes: { color: 'Gold' },
        mrpPaise: 45000,
        pricePaise: 35000,
        minPricePaise: 25000,
        costPaise: 16000,
        reorderLevel: 5,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const movements: LocalStockMovement[] = [
      {
        id: generateUuidV7(nowMs + 14),
        businessId: shoeBizId,
        variantId: var1Id,
        qtyDelta: 20,
        reason: 'opening',
        refId: null,
        note: 'Demo opening',
        createdBy: userId,
        deviceId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: generateUuidV7(nowMs + 15),
        businessId: nurseryBizId,
        variantId: var2Id,
        qtyDelta: 15,
        reason: 'opening',
        refId: null,
        note: 'Demo opening',
        createdBy: userId,
        deviceId: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: generateUuidV7(nowMs + 16),
        businessId: jewelBizId,
        variantId: var3Id,
        qtyDelta: 12,
        reason: 'opening',
        refId: null,
        note: 'Demo opening',
        createdBy: userId,
        deviceId: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const custId = generateUuidV7(nowMs + 17);
    const customer: LocalCustomer = {
      id: custId,
      orgId,
      phone: '+919000000099',
      name: 'Demo Customer',
      whatsappOk: false,
      consentAt: null,
      notes: 'Sample customer',
      anonymizedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const billId = generateUuidV7(nowMs + 18);
    const bill: LocalBill = {
      id: billId,
      businessId: shoeBizId,
      billNo: formatBillNumber('DEMSH', 'D1', 1),
      deviceId: null,
      customerId: custId,
      subtotalPaise: 60000,
      itemDiscountPaise: 0,
      billDiscountPaise: 0,
      coinRedeemed: 0,
      coinDiscountPaise: 0,
      roundOffPaise: 0,
      totalPaise: 60000,
      status: 'completed',
      approvedBy: null,
      publicToken: randomHex(16),
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    };
    const billItem: LocalBillItem = {
      id: generateUuidV7(nowMs + 19),
      billId,
      businessId: shoeBizId,
      variantId: var1Id,
      nameSnapshot: 'Bata Comfit Sandal',
      barcodeSnapshot: '8901000000001',
      attributesSnapshot: { size: '7', color: 'Brown' },
      qty: 1,
      mrpPaise: 70000,
      unitPricePaise: 60000,
      discountPaise: 0,
      lineTotalPaise: 60000,
      costSnapshotPaise: 35000,
      createdAt: now,
      updatedAt: now,
    };
    const payment: LocalPayment = {
      id: generateUuidV7(nowMs + 20),
      billId,
      businessId: shoeBizId,
      method: 'cash',
      amountPaise: 60000,
      reference: '',
      createdAt: now,
      updatedAt: now,
    };
    const coinEntry: LocalCoinLedger = {
      id: generateUuidV7(nowMs + 21),
      orgId,
      customerId: custId,
      businessId: shoeBizId,
      billId,
      type: 'earn',
      coins: 10,
      note: bill.billNo,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    };

    const salt = randomHex(8);
    const secretHash = await hashSaltedSecret('demo1234', salt);
    const account: LocalAuthAccount = {
      id: userId,
      orgId,
      businessId: null,
      shopCode: 'DEMSH',
      username: `demo_${userId.slice(0, 6)}`,
      displayName: 'Demo Owner',
      role: 'owner',
      permissions: ROLE_PRESETS.owner,
      maxDiscountPercent: 100,
      active: true,
      salt,
      secretHash,
      failedAttempts: 0,
      lockedUntil: null,
      language: 'en',
      createdAt: now,
      updatedAt: now,
    };

    const session: LocalSession = {
      key: 'current',
      userId,
      orgId,
      activeBusinessId: shoeBizId,
      displayName: 'Demo Owner',
      username: account.username,
      role: 'owner',
      permissions: ROLE_PRESETS.owner,
      maxDiscountPercent: 100,
      onboardingCompleted: true,
      expiresAt,
      updatedAt: now,
    };

    await db.transaction(
      'rw',
      [
        db.organizations,
        db.businesses,
        db.categories,
        db.products,
        db.variants,
        db.stockMovements,
        db.customers,
        db.bills,
        db.billItems,
        db.payments,
        db.coinLedger,
        db.authAccounts,
        db.sessions,
      ],
      async () => {
        await db.organizations.put(org);
        await db.businesses.bulkPut(businesses);
        await db.categories.bulkPut(categories);
        await db.products.bulkPut(products);
        await db.variants.bulkPut(variants);
        await db.stockMovements.bulkPut(movements);
        await db.customers.put(customer);
        await db.bills.put(bill);
        await db.billItems.put(billItem);
        await db.payments.put(payment);
        await db.coinLedger.put(coinEntry);
        await db.authAccounts.put(account);
        await db.sessions.put(session);
      },
    );

    return session;
  },
};
