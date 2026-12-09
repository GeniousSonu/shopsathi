export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string;
          actor: string;
          business_id: string | null;
          created_at: string;
          entity: string;
          entity_id: string | null;
          id: string;
          meta: NonNullable<Json>;
          org_id: string;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor: string;
          business_id?: string | null;
          created_at?: string;
          entity: string;
          entity_id?: string | null;
          id?: string;
          meta?: NonNullable<Json>;
          org_id: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          action?: string;
          actor?: string;
          business_id?: string | null;
          created_at?: string;
          entity?: string;
          entity_id?: string | null;
          id?: string;
          meta?: NonNullable<Json>;
          org_id?: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_log_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'audit_log_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      bill_items: {
        Row: {
          attributes_snapshot: NonNullable<Json>;
          barcode_snapshot: string;
          bill_id: string;
          business_id: string;
          cost_snapshot_paise: number;
          created_at: string;
          discount_paise: number;
          id: string;
          line_total_paise: number;
          mrp_paise: number;
          name_snapshot: string;
          qty: number;
          sync_seq: number;
          unit_price_paise: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          attributes_snapshot?: NonNullable<Json>;
          barcode_snapshot: string;
          bill_id: string;
          business_id: string;
          cost_snapshot_paise?: number;
          created_at?: string;
          discount_paise?: number;
          id?: string;
          line_total_paise: number;
          mrp_paise: number;
          name_snapshot: string;
          qty: number;
          sync_seq?: number;
          unit_price_paise: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          attributes_snapshot?: NonNullable<Json>;
          barcode_snapshot?: string;
          bill_id?: string;
          business_id?: string;
          cost_snapshot_paise?: number;
          created_at?: string;
          discount_paise?: number;
          id?: string;
          line_total_paise?: number;
          mrp_paise?: number;
          name_snapshot?: string;
          qty?: number;
          sync_seq?: number;
          unit_price_paise?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bill_items_bill_id_fkey';
            columns: ['bill_id'];
            isOneToOne: false;
            referencedRelation: 'bills';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bill_items_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bill_items_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bill_items_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants_cashier';
            referencedColumns: ['id'];
          },
        ];
      };
      bills: {
        Row: {
          approved_by: string | null;
          bill_discount_paise: number;
          bill_no: string;
          business_id: string;
          coin_discount_paise: number;
          coin_redeemed: number;
          created_at: string;
          created_by: string;
          customer_id: string | null;
          device_id: string | null;
          exchange_of: string | null;
          id: string;
          item_discount_paise: number;
          needs_review: boolean;
          public_token: string;
          round_off_paise: number;
          status: string;
          subtotal_paise: number;
          sync_seq: number;
          total_paise: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_by?: string | null;
          bill_discount_paise?: number;
          bill_no: string;
          business_id: string;
          coin_discount_paise?: number;
          coin_redeemed?: number;
          created_at?: string;
          created_by: string;
          customer_id?: string | null;
          device_id?: string | null;
          exchange_of?: string | null;
          id?: string;
          item_discount_paise?: number;
          needs_review?: boolean;
          public_token: string;
          round_off_paise?: number;
          status?: string;
          subtotal_paise: number;
          sync_seq?: number;
          total_paise: number;
          updated_at?: string;
        };
        Update: {
          approved_by?: string | null;
          bill_discount_paise?: number;
          bill_no?: string;
          business_id?: string;
          coin_discount_paise?: number;
          coin_redeemed?: number;
          created_at?: string;
          created_by?: string;
          customer_id?: string | null;
          device_id?: string | null;
          exchange_of?: string | null;
          id?: string;
          item_discount_paise?: number;
          needs_review?: boolean;
          public_token?: string;
          round_off_paise?: number;
          status?: string;
          subtotal_paise?: number;
          sync_seq?: number;
          total_paise?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bills_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bills_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
        ];
      };
      businesses: {
        Row: {
          address: string;
          allow_negative_stock: boolean;
          categories_seeded_at: string | null;
          code: string;
          coin_override: Json | null;
          created_at: string;
          deleted_at: string | null;
          gstin: string | null;
          id: string;
          name: string;
          org_id: string;
          phone: string;
          printer_paper: number;
          receipt_footer: string;
          redeem_verification: string;
          require_pin_for_redeem: boolean;
          round_off_enabled: boolean;
          sync_seq: number;
          type: string;
          updated_at: string;
          upi_id: string | null;
          verify_customer_phone: boolean;
        };
        ComputedFields: never;
        Insert: {
          address?: string;
          allow_negative_stock?: boolean;
          categories_seeded_at?: string | null;
          code: string;
          coin_override?: Json | null;
          created_at?: string;
          deleted_at?: string | null;
          gstin?: string | null;
          id?: string;
          name: string;
          org_id: string;
          phone?: string;
          printer_paper?: number;
          receipt_footer?: string;
          redeem_verification?: string;
          require_pin_for_redeem?: boolean;
          round_off_enabled?: boolean;
          sync_seq?: number;
          type?: string;
          updated_at?: string;
          upi_id?: string | null;
          verify_customer_phone?: boolean;
        };
        Update: {
          address?: string;
          allow_negative_stock?: boolean;
          categories_seeded_at?: string | null;
          code?: string;
          coin_override?: Json | null;
          created_at?: string;
          deleted_at?: string | null;
          gstin?: string | null;
          id?: string;
          name?: string;
          org_id?: string;
          phone?: string;
          printer_paper?: number;
          receipt_footer?: string;
          redeem_verification?: string;
          require_pin_for_redeem?: boolean;
          round_off_enabled?: boolean;
          sync_seq?: number;
          type?: string;
          updated_at?: string;
          upi_id?: string | null;
          verify_customer_phone?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'businesses_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      categories: {
        Row: {
          business_id: string;
          created_at: string;
          deleted_at: string | null;
          id: string;
          name: string;
          sort_order: number;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name: string;
          sort_order?: number;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          name?: string;
          sort_order?: number;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'categories_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      coin_ledger: {
        Row: {
          bill_id: string | null;
          business_id: string;
          coins: number;
          created_at: string;
          created_by: string;
          customer_id: string;
          id: string;
          note: string;
          org_id: string;
          sync_seq: number;
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bill_id?: string | null;
          business_id: string;
          coins: number;
          created_at?: string;
          created_by: string;
          customer_id: string;
          id?: string;
          note?: string;
          org_id: string;
          sync_seq?: number;
          type: string;
          updated_at?: string;
        };
        Update: {
          bill_id?: string | null;
          business_id?: string;
          coins?: number;
          created_at?: string;
          created_by?: string;
          customer_id?: string;
          id?: string;
          note?: string;
          org_id?: string;
          sync_seq?: number;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'coin_ledger_bill_id_fkey';
            columns: ['bill_id'];
            isOneToOne: false;
            referencedRelation: 'bills';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coin_ledger_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coin_ledger_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coin_ledger_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      credit_ledger: {
        Row: {
          amount_paise: number;
          bill_id: string | null;
          business_id: string;
          created_at: string;
          created_by: string;
          customer_id: string;
          id: string;
          note: string;
          org_id: string;
          sync_seq: number;
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          bill_id?: string | null;
          business_id: string;
          created_at?: string;
          created_by: string;
          customer_id: string;
          id?: string;
          note?: string;
          org_id: string;
          sync_seq?: number;
          type: string;
          updated_at?: string;
        };
        Update: {
          amount_paise?: number;
          bill_id?: string | null;
          business_id?: string;
          created_at?: string;
          created_by?: string;
          customer_id?: string;
          id?: string;
          note?: string;
          org_id?: string;
          sync_seq?: number;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_ledger_bill_id_fkey';
            columns: ['bill_id'];
            isOneToOne: false;
            referencedRelation: 'bills';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'credit_ledger_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'credit_ledger_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'credit_ledger_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      customers: {
        Row: {
          anonymized_at: string | null;
          consent_at: string | null;
          created_at: string;
          id: string;
          name: string;
          notes: string;
          org_id: string;
          phone: string;
          sync_seq: number;
          updated_at: string;
          verified_at: string | null;
          whatsapp_ok: boolean;
        };
        ComputedFields: never;
        Insert: {
          anonymized_at?: string | null;
          consent_at?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string;
          org_id: string;
          phone: string;
          sync_seq?: number;
          updated_at?: string;
          verified_at?: string | null;
          whatsapp_ok?: boolean;
        };
        Update: {
          anonymized_at?: string | null;
          consent_at?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          notes?: string;
          org_id?: string;
          phone?: string;
          sync_seq?: number;
          updated_at?: string;
          verified_at?: string | null;
          whatsapp_ok?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'customers_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      devices: {
        Row: {
          business_id: string;
          code: string;
          created_at: string;
          id: string;
          last_sequence: number;
          name: string;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          code: string;
          created_at?: string;
          id?: string;
          last_sequence?: number;
          name: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          business_id?: string;
          code?: string;
          created_at?: string;
          id?: string;
          last_sequence?: number;
          name?: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'devices_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      memberships: {
        Row: {
          active: boolean;
          business_id: string | null;
          created_at: string;
          id: string;
          max_discount_percent: number;
          org_id: string;
          permissions: NonNullable<Json>;
          role: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          business_id?: string | null;
          created_at?: string;
          id?: string;
          max_discount_percent?: number;
          org_id: string;
          permissions?: NonNullable<Json>;
          role: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          active?: boolean;
          business_id?: string | null;
          created_at?: string;
          id?: string;
          max_discount_percent?: number;
          org_id?: string;
          permissions?: NonNullable<Json>;
          role?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'memberships_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'memberships_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      organizations: {
        Row: {
          coin_name: string;
          coin_value_paise: number;
          created_at: string;
          demo_expires_at: string | null;
          earn_amount_paise: number;
          earn_coins: number;
          expiry_months: number | null;
          id: string;
          is_demo: boolean;
          max_redeem_coins: number;
          name: string;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          coin_name?: string;
          coin_value_paise?: number;
          created_at?: string;
          demo_expires_at?: string | null;
          earn_amount_paise?: number;
          earn_coins?: number;
          expiry_months?: number | null;
          id?: string;
          is_demo?: boolean;
          max_redeem_coins?: number;
          name: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          coin_name?: string;
          coin_value_paise?: number;
          created_at?: string;
          demo_expires_at?: string | null;
          earn_amount_paise?: number;
          earn_coins?: number;
          expiry_months?: number | null;
          id?: string;
          is_demo?: boolean;
          max_redeem_coins?: number;
          name?: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          amount_paise: number;
          bill_id: string;
          business_id: string;
          created_at: string;
          id: string;
          method: string;
          reference: string;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          bill_id: string;
          business_id: string;
          created_at?: string;
          id?: string;
          method: string;
          reference?: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          amount_paise?: number;
          bill_id?: string;
          business_id?: string;
          created_at?: string;
          id?: string;
          method?: string;
          reference?: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_bill_id_fkey';
            columns: ['bill_id'];
            isOneToOne: false;
            referencedRelation: 'bills';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_admins: {
        Row: {
          created_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      platform_config: {
        Row: {
          data_epoch: number;
          id: number;
          reset_local: boolean;
          support_contact: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          data_epoch?: number;
          id?: number;
          reset_local?: boolean;
          support_contact?: string;
          updated_at?: string;
        };
        Update: {
          data_epoch?: number;
          id?: number;
          reset_local?: boolean;
          support_contact?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      business_vocab: {
        Row: {
          business_id: string;
          created_at: string;
          id: string;
          kind: string;
          org_id: string;
          sync_seq: number;
          updated_at: string;
          uses_count: number;
          value: string;
        };
        Insert: {
          business_id: string;
          created_at?: string;
          id?: string;
          kind: string;
          org_id: string;
          sync_seq?: number;
          updated_at?: string;
          uses_count?: number;
          value: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          org_id?: string;
          sync_seq?: number;
          updated_at?: string;
          uses_count?: number;
          value?: string;
        };
        Relationships: [];
      };
      product_images: {
        Row: {
          business_id: string;
          bytes: number;
          created_at: string;
          created_by: string;
          height: number;
          id: string;
          mime: string;
          org_id: string;
          path: string;
          product_id: string | null;
          sha256: string;
          status: string;
          sync_seq: number;
          thumb_path: string;
          updated_at: string;
          variant_id: string | null;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          bytes: number;
          created_at?: string;
          created_by: string;
          height: number;
          id?: string;
          mime: string;
          org_id: string;
          path: string;
          product_id?: string | null;
          sha256: string;
          status?: string;
          sync_seq?: number;
          thumb_path: string;
          updated_at?: string;
          variant_id?: string | null;
          width: number;
        };
        Update: {
          business_id?: string;
          bytes?: number;
          created_at?: string;
          created_by?: string;
          height?: number;
          id?: string;
          mime?: string;
          org_id?: string;
          path?: string;
          product_id?: string | null;
          sha256?: string;
          status?: string;
          sync_seq?: number;
          thumb_path?: string;
          updated_at?: string;
          variant_id?: string | null;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'product_images_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_images_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_images_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_images_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'product_images_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants_cashier';
            referencedColumns: ['id'];
          },
        ];
      };
      products: {
        Row: {
          active: boolean;
          brand: string;
          business_id: string;
          category_id: string | null;
          created_at: string;
          id: string;
          image_id: string | null;
          image_path: string | null;
          name: string;
          quick_sell: boolean;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          brand?: string;
          business_id: string;
          category_id?: string | null;
          created_at?: string;
          id?: string;
          image_id?: string | null;
          image_path?: string | null;
          name: string;
          quick_sell?: boolean;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          brand?: string;
          business_id?: string;
          category_id?: string | null;
          created_at?: string;
          id?: string;
          image_id?: string | null;
          image_path?: string | null;
          name?: string;
          quick_sell?: boolean;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'products_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'products_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'products_image_id_fkey';
            columns: ['image_id'];
            isOneToOne: false;
            referencedRelation: 'product_images';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          language: string;
          org_id: string;
          updated_at: string;
          user_id: string;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name: string;
          language?: string;
          org_id: string;
          updated_at?: string;
          user_id: string;
          username: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          language?: string;
          org_id?: string;
          updated_at?: string;
          user_id?: string;
          username?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      recovery_codes: {
        Row: {
          code_hash: string;
          created_at: string;
          id: string;
          org_id: string;
          used_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          created_at?: string;
          id?: string;
          org_id: string;
          used_at?: string | null;
          user_id: string;
        };
        Update: {
          code_hash?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          used_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recovery_codes_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      return_items: {
        Row: {
          bill_item_id: string;
          business_id: string;
          created_at: string;
          damaged: boolean;
          id: string;
          qty: number;
          refund_paise: number;
          restock: boolean;
          return_id: string;
          sync_seq: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          bill_item_id: string;
          business_id: string;
          created_at?: string;
          damaged?: boolean;
          id?: string;
          qty: number;
          refund_paise: number;
          restock?: boolean;
          return_id: string;
          sync_seq?: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          bill_item_id?: string;
          business_id?: string;
          created_at?: string;
          damaged?: boolean;
          id?: string;
          qty?: number;
          refund_paise?: number;
          restock?: boolean;
          return_id?: string;
          sync_seq?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'return_items_bill_item_id_fkey';
            columns: ['bill_item_id'];
            isOneToOne: false;
            referencedRelation: 'bill_items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'return_items_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'return_items_return_id_fkey';
            columns: ['return_id'];
            isOneToOne: false;
            referencedRelation: 'returns';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'return_items_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'return_items_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants_cashier';
            referencedColumns: ['id'];
          },
        ];
      };
      returns: {
        Row: {
          approved_by: string | null;
          business_id: string;
          created_at: string;
          created_by: string;
          exchange_bill_id: string | null;
          id: string;
          original_bill_id: string;
          reason: string;
          refund_method: string;
          refund_paise: number;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_by?: string | null;
          business_id: string;
          created_at?: string;
          created_by: string;
          exchange_bill_id?: string | null;
          id?: string;
          original_bill_id: string;
          reason?: string;
          refund_method: string;
          refund_paise: number;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          approved_by?: string | null;
          business_id?: string;
          created_at?: string;
          created_by?: string;
          exchange_bill_id?: string | null;
          id?: string;
          original_bill_id?: string;
          reason?: string;
          refund_method?: string;
          refund_paise?: number;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'returns_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'returns_original_bill_id_fkey';
            columns: ['original_bill_id'];
            isOneToOne: false;
            referencedRelation: 'bills';
            referencedColumns: ['id'];
          },
        ];
      };
      schema_version: {
        Row: {
          current_version: number;
          id: number;
          min_supported_client_version: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          current_version?: number;
          id?: number;
          min_supported_client_version?: number;
          updated_at?: string;
        };
        Update: {
          current_version?: number;
          id?: number;
          min_supported_client_version?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      staff_pin_auth: {
        Row: {
          created_at: string;
          failed_attempts: number;
          locked_until: string | null;
          org_id: string;
          pin_hash: string;
          pin_salt: string;
          shop_code: string;
          updated_at: string;
          user_id: string;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          failed_attempts?: number;
          locked_until?: string | null;
          org_id: string;
          pin_hash: string;
          pin_salt: string;
          shop_code: string;
          updated_at?: string;
          user_id: string;
          username: string;
        };
        Update: {
          created_at?: string;
          failed_attempts?: number;
          locked_until?: string | null;
          org_id?: string;
          pin_hash?: string;
          pin_salt?: string;
          shop_code?: string;
          updated_at?: string;
          user_id?: string;
          username?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_pin_auth_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_movements: {
        Row: {
          business_id: string;
          created_at: string;
          created_by: string;
          device_id: string | null;
          id: string;
          note: string;
          qty_delta: number;
          reason: string;
          ref_id: string | null;
          sync_seq: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          business_id: string;
          created_at?: string;
          created_by: string;
          device_id?: string | null;
          id?: string;
          note?: string;
          qty_delta: number;
          reason: string;
          ref_id?: string | null;
          sync_seq?: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          business_id?: string;
          created_at?: string;
          created_by?: string;
          device_id?: string | null;
          id?: string;
          note?: string;
          qty_delta?: number;
          reason?: string;
          ref_id?: string | null;
          sync_seq?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_movements_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_movements_variant_id_fkey';
            columns: ['variant_id'];
            isOneToOne: false;
            referencedRelation: 'variants_cashier';
            referencedColumns: ['id'];
          },
        ];
      };
      storage_usage: {
        Row: {
          bytes: number;
          org_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bytes?: number;
          org_id: string;
          updated_at?: string;
        };
        Update: {
          bytes?: number;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'storage_usage_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      subscriptions: {
        Row: {
          created_at: string;
          ends_at: string | null;
          granted_by: string | null;
          id: string;
          notes: string | null;
          org_id: string;
          payment_ref: string | null;
          plan: string;
          source: string;
          starts_at: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_at?: string | null;
          granted_by?: string | null;
          id?: string;
          notes?: string | null;
          org_id: string;
          payment_ref?: string | null;
          plan: string;
          source?: string;
          starts_at?: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          ends_at?: string | null;
          granted_by?: string | null;
          id?: string;
          notes?: string | null;
          org_id?: string;
          payment_ref?: string | null;
          plan?: string;
          source?: string;
          starts_at?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscriptions_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      sync_drift_counters: {
        Row: {
          hit_count: number;
          key_name: string;
          last_seen_at: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          hit_count?: number;
          key_name: string;
          last_seen_at?: string;
          table_name: string;
        };
        Update: {
          hit_count?: number;
          key_name?: string;
          last_seen_at?: string;
          table_name?: string;
        };
        Relationships: [];
      };
      variants: {
        Row: {
          active: boolean;
          attributes: NonNullable<Json>;
          barcode: string;
          barcode_norm: string | null;
          business_id: string;
          cost_paise: number;
          created_at: string;
          id: string;
          image_id: string | null;
          min_price_paise: number;
          mrp_paise: number;
          price_paise: number;
          product_id: string;
          reorder_level: number;
          sku: string;
          sync_seq: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          attributes?: NonNullable<Json>;
          barcode: string;
          barcode_norm?: string | null;
          business_id: string;
          cost_paise?: number;
          created_at?: string;
          id?: string;
          image_id?: string | null;
          min_price_paise?: number;
          mrp_paise: number;
          price_paise: number;
          product_id: string;
          reorder_level?: number;
          sku: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          attributes?: NonNullable<Json>;
          barcode?: string;
          barcode_norm?: string | null;
          business_id?: string;
          cost_paise?: number;
          created_at?: string;
          id?: string;
          image_id?: string | null;
          min_price_paise?: number;
          mrp_paise?: number;
          price_paise?: number;
          product_id?: string;
          reorder_level?: number;
          sku?: string;
          sync_seq?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'variants_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'variants_image_id_fkey';
            columns: ['image_id'];
            isOneToOne: false;
            referencedRelation: 'product_images';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'variants_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      wa_auth_state: {
        Row: {
          key: string;
          session_id: string;
          updated_at: string;
          value: string;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          session_id: string;
          updated_at?: string;
          value: string;
        };
        Update: {
          key?: string;
          session_id?: string;
          updated_at?: string;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wa_auth_state_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'wa_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      wa_gateway_heartbeat: {
        Row: {
          beat_at: string;
          gateway_id: string;
          session_count: number;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          beat_at?: string;
          gateway_id: string;
          session_count?: number;
          version?: string;
        };
        Update: {
          beat_at?: string;
          gateway_id?: string;
          session_count?: number;
          version?: string;
        };
        Relationships: [];
      };
      wa_jid_cache: {
        Row: {
          checked_at: string;
          exists_on_wa: boolean;
          jid: string | null;
          lid: string | null;
          phone_e164: string;
        };
        ComputedFields: never;
        Insert: {
          checked_at?: string;
          exists_on_wa: boolean;
          jid?: string | null;
          lid?: string | null;
          phone_e164: string;
        };
        Update: {
          checked_at?: string;
          exists_on_wa?: boolean;
          jid?: string | null;
          lid?: string | null;
          phone_e164?: string;
        };
        Relationships: [];
      };
      wa_message_log: {
        Row: {
          created_at: string;
          delivered_at: string | null;
          error_code: string | null;
          id: string;
          kind: string;
          masked_phone: string;
          org_id: string | null;
          outbox_id: string | null;
          read_at: string | null;
          sent_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          delivered_at?: string | null;
          error_code?: string | null;
          id?: string;
          kind: string;
          masked_phone: string;
          org_id?: string | null;
          outbox_id?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
          status: string;
        };
        Update: {
          created_at?: string;
          delivered_at?: string | null;
          error_code?: string | null;
          id?: string;
          kind?: string;
          masked_phone?: string;
          org_id?: string | null;
          outbox_id?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wa_message_log_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'wa_message_log_outbox_id_fkey';
            columns: ['outbox_id'];
            isOneToOne: false;
            referencedRelation: 'wa_outbox';
            referencedColumns: ['id'];
          },
        ];
      };
      wa_optouts: {
        Row: {
          opted_out_at: string;
          org_id: string;
          phone_hash: string;
        };
        ComputedFields: never;
        Insert: {
          opted_out_at?: string;
          org_id: string;
          phone_hash: string;
        };
        Update: {
          opted_out_at?: string;
          org_id?: string;
          phone_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wa_optouts_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      wa_otps: {
        Row: {
          attempts: number;
          code_hash: string;
          consumed_at: string | null;
          created_at: string;
          expires_at: string;
          id: string;
          org_id: string | null;
          phone_hash: string;
          purpose: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          code_hash: string;
          consumed_at?: string | null;
          created_at?: string;
          expires_at: string;
          id?: string;
          org_id?: string | null;
          phone_hash: string;
          purpose: string;
        };
        Update: {
          attempts?: number;
          code_hash?: string;
          consumed_at?: string | null;
          created_at?: string;
          expires_at?: string;
          id?: string;
          org_id?: string | null;
          phone_hash?: string;
          purpose?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wa_otps_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      wa_outbox: {
        Row: {
          attempts: number;
          business_id: string | null;
          claimed_at: string | null;
          claimed_by: string | null;
          created_at: string;
          dedupe_key: string;
          error_code: string | null;
          id: string;
          kind: string;
          lang: string;
          next_attempt_at: string;
          org_id: string | null;
          params: NonNullable<Json>;
          priority: number;
          provider_message_id: string | null;
          scope: string;
          sent_at: string | null;
          status: string;
          template_key: string;
          to_phone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          business_id?: string | null;
          claimed_at?: string | null;
          claimed_by?: string | null;
          created_at?: string;
          dedupe_key: string;
          error_code?: string | null;
          id?: string;
          kind: string;
          lang?: string;
          next_attempt_at?: string;
          org_id?: string | null;
          params?: NonNullable<Json>;
          priority?: number;
          provider_message_id?: string | null;
          scope?: string;
          sent_at?: string | null;
          status?: string;
          template_key: string;
          to_phone: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          business_id?: string | null;
          claimed_at?: string | null;
          claimed_by?: string | null;
          created_at?: string;
          dedupe_key?: string;
          error_code?: string | null;
          id?: string;
          kind?: string;
          lang?: string;
          next_attempt_at?: string;
          org_id?: string | null;
          params?: NonNullable<Json>;
          priority?: number;
          provider_message_id?: string | null;
          scope?: string;
          sent_at?: string | null;
          status?: string;
          template_key?: string;
          to_phone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wa_outbox_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'wa_outbox_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      wa_sessions: {
        Row: {
          consecutive_failures: number;
          created_at: string;
          daily_cap: number;
          hourly_cap: number;
          id: string;
          kill_switch: boolean;
          last_connected_at: string | null;
          last_error: string | null;
          org_id: string | null;
          pairing_code: string | null;
          pairing_phone: string | null;
          phone_masked: string | null;
          qr_data: string | null;
          scope: string;
          settings: NonNullable<Json>;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          consecutive_failures?: number;
          created_at?: string;
          daily_cap?: number;
          hourly_cap?: number;
          id?: string;
          kill_switch?: boolean;
          last_connected_at?: string | null;
          last_error?: string | null;
          org_id?: string | null;
          pairing_code?: string | null;
          pairing_phone?: string | null;
          phone_masked?: string | null;
          qr_data?: string | null;
          scope: string;
          settings?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
        };
        Update: {
          consecutive_failures?: number;
          created_at?: string;
          daily_cap?: number;
          hourly_cap?: number;
          id?: string;
          kill_switch?: boolean;
          last_connected_at?: string | null;
          last_error?: string | null;
          org_id?: string | null;
          pairing_code?: string | null;
          pairing_phone?: string | null;
          phone_masked?: string | null;
          qr_data?: string | null;
          scope?: string;
          settings?: NonNullable<Json>;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'wa_sessions_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      variants_cashier: {
        Row: {
          active: boolean | null;
          attributes: Json | null;
          barcode: string | null;
          business_id: string | null;
          created_at: string | null;
          id: string | null;
          min_price_paise: number | null;
          mrp_paise: number | null;
          price_paise: number | null;
          product_id: string | null;
          reorder_level: number | null;
          sku: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean | null;
          attributes?: Json | null;
          barcode?: string | null;
          business_id?: string | null;
          created_at?: string | null;
          id?: string | null;
          min_price_paise?: number | null;
          mrp_paise?: number | null;
          price_paise?: number | null;
          product_id?: string | null;
          reorder_level?: number | null;
          sku?: string | null;
          updated_at?: string | null;
        };
        Update: {
          active?: boolean | null;
          attributes?: Json | null;
          barcode?: string | null;
          business_id?: string | null;
          created_at?: string | null;
          id?: string | null;
          min_price_paise?: number | null;
          mrp_paise?: number | null;
          price_paise?: number | null;
          product_id?: string | null;
          reorder_level?: number | null;
          sku?: string | null;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'variants_business_id_fkey';
            columns: ['business_id'];
            isOneToOne: false;
            referencedRelation: 'businesses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'variants_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      can_access_business: { Args: { p_business_id: string }; Returns: boolean };
      can_biz_permission: {
        Args: { p_business_id: string; p_key: string };
        Returns: boolean;
      };
      claim_wa_outbox: {
        Args: { p_gateway_id: string; p_limit?: number };
        Returns: {
          attempts: number;
          business_id: string | null;
          claimed_at: string | null;
          claimed_by: string | null;
          created_at: string;
          dedupe_key: string;
          error_code: string | null;
          id: string;
          kind: string;
          lang: string;
          next_attempt_at: string;
          org_id: string | null;
          params: NonNullable<Json>;
          priority: number;
          provider_message_id: string | null;
          scope: string;
          sent_at: string | null;
          status: string;
          template_key: string;
          to_phone: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'wa_outbox';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      cleanup_old_wa_message_logs: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      get_public_bill: { Args: { p_token: string }; Returns: Json };
      get_wa_session_status: { Args: { p_org_id: string }; Returns: Json };
      has_business_access:
        | { Args: { p_business_id: string }; Returns: boolean }
        | {
            Args: { p_business_id: string; p_org_id: string };
            Returns: boolean;
          };
      has_permission:
        | { Args: { p_business_id: string; p_key: string }; Returns: boolean }
        | {
            Args: { p_business_id: string; p_key: string; p_org_id: string };
            Returns: boolean;
          };
      is_org_member: { Args: { p_org_id: string }; Returns: boolean };
      is_org_owner: { Args: { p_org_id: string }; Returns: boolean };
      request_wa_link: {
        Args: { p_org_id: string; p_pairing_phone: string };
        Returns: {
          consecutive_failures: number;
          created_at: string;
          daily_cap: number;
          hourly_cap: number;
          id: string;
          kill_switch: boolean;
          last_connected_at: string | null;
          last_error: string | null;
          org_id: string | null;
          pairing_code: string | null;
          pairing_phone: string | null;
          phone_masked: string | null;
          qr_data: string | null;
          scope: string;
          settings: NonNullable<Json>;
          status: string;
          updated_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'wa_sessions';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_can_write_org: {
        Args: { p_created_at: string; p_org_id: string };
        Returns: string;
      };
      sync_pull: {
        Args: {
          client_schema_version?: number;
          cursors?: Json;
          page_limit?: number;
        };
        Returns: Json;
      };
      sync_push: {
        Args: { batch: Json; client_schema_version?: number };
        Returns: Json;
      };
      sync_record_drift: {
        Args: { p_keys: string[]; p_table: string };
        Returns: undefined;
      };
      toggle_wa_kill_switch: {
        Args: { p_org_id: string; p_paused: boolean };
        Returns: undefined;
      };
      unlink_wa_session: { Args: { p_org_id: string }; Returns: undefined };
      update_wa_session_settings: {
        Args: { p_org_id: string; p_settings: Json };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
