export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      accounts: {
        Row: {
          created_at: string | null;
          created_by: string | null;
          email: string | null;
          id: string;
          name: string;
          picture_url: string | null;
          public_data: NonNullable<Json>;
          updated_at: string | null;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          name: string;
          picture_url?: string | null;
          public_data?: NonNullable<Json>;
          updated_at?: string | null;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string | null;
          created_by?: string | null;
          email?: string | null;
          id?: string;
          name?: string;
          picture_url?: string | null;
          public_data?: NonNullable<Json>;
          updated_at?: string | null;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      addresses: {
        Row: {
          apartment: string | null;
          area: string;
          building: string | null;
          created_at: string;
          customer_id: string;
          floor: string | null;
          governorate_id: string;
          id: string;
          is_default: boolean;
          label: string;
          landmark: string | null;
          phone: string;
          recipient_name: string;
          street: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          apartment?: string | null;
          area: string;
          building?: string | null;
          created_at?: string;
          customer_id: string;
          floor?: string | null;
          governorate_id: string;
          id?: string;
          is_default?: boolean;
          label?: string;
          landmark?: string | null;
          phone: string;
          recipient_name: string;
          street: string;
          updated_at?: string;
        };
        Update: {
          apartment?: string | null;
          area?: string;
          building?: string | null;
          created_at?: string;
          customer_id?: string;
          floor?: string | null;
          governorate_id?: string;
          id?: string;
          is_default?: boolean;
          label?: string;
          landmark?: string | null;
          phone?: string;
          recipient_name?: string;
          street?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'addresses_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'addresses_governorate_id_fkey';
            columns: ['governorate_id'];
            isOneToOne: false;
            referencedRelation: 'governorates';
            referencedColumns: ['id'];
          },
        ];
      };
      admin_role_permissions: {
        Row: {
          access: string;
          role_key: string;
          section_key: string;
          section_label_ar: string;
        };
        ComputedFields: never;
        Insert: {
          access: string;
          role_key: string;
          section_key: string;
          section_label_ar: string;
        };
        Update: {
          access?: string;
          role_key?: string;
          section_key?: string;
          section_label_ar?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'admin_role_permissions_role_key_fkey';
            columns: ['role_key'];
            isOneToOne: false;
            referencedRelation: 'admin_roles';
            referencedColumns: ['key'];
          },
        ];
      };
      admin_roles: {
        Row: {
          key: string;
          label_ar: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          label_ar: string;
          sort_order?: number;
        };
        Update: {
          key?: string;
          label_ar?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      admin_team: {
        Row: {
          auth_user_id: string | null;
          created_at: string;
          email: string;
          id: string;
          is_active: boolean;
          last_login_label: string | null;
          name: string;
          role_key: string;
        };
        ComputedFields: never;
        Insert: {
          auth_user_id?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          is_active?: boolean;
          last_login_label?: string | null;
          name: string;
          role_key: string;
        };
        Update: {
          auth_user_id?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          is_active?: boolean;
          last_login_label?: string | null;
          name?: string;
          role_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'admin_team_role_key_fkey';
            columns: ['role_key'];
            isOneToOne: false;
            referencedRelation: 'admin_roles';
            referencedColumns: ['key'];
          },
        ];
      };
      affiliate_commissions: {
        Row: {
          affiliate_id: string;
          affiliate_pct: number;
          amount_egp: number;
          available_at: string | null;
          click_id: string | null;
          closed_at: string | null;
          confirmed_at: string | null;
          created_at: string;
          id: string;
          link_id: string | null;
          note: string | null;
          order_id: string;
          order_item_id: string;
          product_id: string | null;
          qty: number;
          returned_qty: number;
          review_note: string | null;
          review_status: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          reviewed_by_name: string | null;
          risk_reasons: string[];
          status: string;
          unit_commission_egp: number;
          commission_value: number | null;
        };
        ComputedFields: 'commission_value';
        Insert: {
          affiliate_id: string;
          affiliate_pct: number;
          amount_egp: number;
          available_at?: string | null;
          click_id?: string | null;
          closed_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          id?: string;
          link_id?: string | null;
          note?: string | null;
          order_id: string;
          order_item_id: string;
          product_id?: string | null;
          qty: number;
          returned_qty?: number;
          review_note?: string | null;
          review_status?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_by_name?: string | null;
          risk_reasons?: string[];
          status?: string;
          unit_commission_egp: number;
        };
        Update: {
          affiliate_id?: string;
          affiliate_pct?: number;
          amount_egp?: number;
          available_at?: string | null;
          click_id?: string | null;
          closed_at?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          id?: string;
          link_id?: string | null;
          note?: string | null;
          order_id?: string;
          order_item_id?: string;
          product_id?: string | null;
          qty?: number;
          returned_qty?: number;
          review_note?: string | null;
          review_status?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_by_name?: string | null;
          risk_reasons?: string[];
          status?: string;
          unit_commission_egp?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'affiliate_commissions_affiliate_id_fkey';
            columns: ['affiliate_id'];
            isOneToOne: false;
            referencedRelation: 'affiliates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_commissions_click_id_fkey';
            columns: ['click_id'];
            isOneToOne: false;
            referencedRelation: 'link_clicks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_commissions_link_id_fkey';
            columns: ['link_id'];
            isOneToOne: false;
            referencedRelation: 'affiliate_links';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_commissions_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_commissions_order_item_id_fkey';
            columns: ['order_item_id'];
            isOneToOne: true;
            referencedRelation: 'order_items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_commissions_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      affiliate_links: {
        Row: {
          affiliate_id: string;
          channel: string;
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          product_id: string;
        };
        ComputedFields: never;
        Insert: {
          affiliate_id: string;
          channel?: string;
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          product_id: string;
        };
        Update: {
          affiliate_id?: string;
          channel?: string;
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          product_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'affiliate_links_affiliate_id_fkey';
            columns: ['affiliate_id'];
            isOneToOne: false;
            referencedRelation: 'affiliates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_links_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      affiliate_withdrawals: {
        Row: {
          account_masked: string | null;
          affiliate_id: string;
          amount_egp: number;
          balance_before_egp: number | null;
          closed_at: string | null;
          closed_by_name: string | null;
          code: string;
          created_at: string;
          from_app: boolean;
          id: string;
          ledger_entry_id: string | null;
          method: Database['public']['Enums']['withdrawal_method'];
          paid_at: string | null;
          paid_by: string | null;
          paid_by_name: string | null;
          payout_account: string | null;
          reference: string | null;
          rejection_reason: string | null;
          requested_at: string;
          risk_flag: boolean;
          status: Database['public']['Enums']['withdrawal_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_masked?: string | null;
          affiliate_id: string;
          amount_egp: number;
          balance_before_egp?: number | null;
          closed_at?: string | null;
          closed_by_name?: string | null;
          code: string;
          created_at?: string;
          from_app?: boolean;
          id?: string;
          ledger_entry_id?: string | null;
          method?: Database['public']['Enums']['withdrawal_method'];
          paid_at?: string | null;
          paid_by?: string | null;
          paid_by_name?: string | null;
          payout_account?: string | null;
          reference?: string | null;
          rejection_reason?: string | null;
          requested_at?: string;
          risk_flag?: boolean;
          status?: Database['public']['Enums']['withdrawal_status'];
          updated_at?: string;
        };
        Update: {
          account_masked?: string | null;
          affiliate_id?: string;
          amount_egp?: number;
          balance_before_egp?: number | null;
          closed_at?: string | null;
          closed_by_name?: string | null;
          code?: string;
          created_at?: string;
          from_app?: boolean;
          id?: string;
          ledger_entry_id?: string | null;
          method?: Database['public']['Enums']['withdrawal_method'];
          paid_at?: string | null;
          paid_by?: string | null;
          paid_by_name?: string | null;
          payout_account?: string | null;
          reference?: string | null;
          rejection_reason?: string | null;
          requested_at?: string;
          risk_flag?: boolean;
          status?: Database['public']['Enums']['withdrawal_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'affiliate_withdrawals_affiliate_id_fkey';
            columns: ['affiliate_id'];
            isOneToOne: false;
            referencedRelation: 'affiliates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_withdrawals_ledger_entry_id_fkey';
            columns: ['ledger_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'affiliate_withdrawals_ledger_entry_id_fkey';
            columns: ['ledger_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'affiliate_withdrawals_ledger_entry_id_fkey';
            columns: ['ledger_entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
        ];
      };
      affiliates: {
        Row: {
          auth_user_id: string | null;
          clicks_30d: number;
          code: string;
          created_at: string;
          earnings_egp: number;
          flags: string[];
          governorate: string | null;
          id: string;
          is_live_demo: boolean;
          joined_at: string;
          membership_tier: Database['public']['Enums']['affiliate_tier'];
          name: string;
          orders_count: number;
          payout_account: string | null;
          payout_account_masked: string | null;
          payout_changed_at: string | null;
          payout_method: string | null;
          pending_egp: number;
          phone_hash: string | null;
          phone_masked: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database['public']['Enums']['affiliate_status'];
          suspend_reason: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auth_user_id?: string | null;
          clicks_30d?: number;
          code: string;
          created_at?: string;
          earnings_egp?: number;
          flags?: string[];
          governorate?: string | null;
          id?: string;
          is_live_demo?: boolean;
          joined_at?: string;
          membership_tier?: Database['public']['Enums']['affiliate_tier'];
          name: string;
          orders_count?: number;
          payout_account?: string | null;
          payout_account_masked?: string | null;
          payout_changed_at?: string | null;
          payout_method?: string | null;
          pending_egp?: number;
          phone_hash?: string | null;
          phone_masked?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database['public']['Enums']['affiliate_status'];
          suspend_reason?: string | null;
          updated_at?: string;
        };
        Update: {
          auth_user_id?: string | null;
          clicks_30d?: number;
          code?: string;
          created_at?: string;
          earnings_egp?: number;
          flags?: string[];
          governorate?: string | null;
          id?: string;
          is_live_demo?: boolean;
          joined_at?: string;
          membership_tier?: Database['public']['Enums']['affiliate_tier'];
          name?: string;
          orders_count?: number;
          payout_account?: string | null;
          payout_account_masked?: string | null;
          payout_changed_at?: string | null;
          payout_method?: string | null;
          pending_egp?: number;
          phone_hash?: string | null;
          phone_masked?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database['public']['Enums']['affiliate_status'];
          suspend_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          actor_kind: string;
          actor_name: string;
          after: Json | null;
          at: string;
          before: Json | null;
          id: number;
          row_id: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          actor_kind: string;
          actor_name: string;
          after?: Json | null;
          at?: string;
          before?: Json | null;
          id?: never;
          row_id?: string | null;
          table_name: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          actor_kind?: string;
          actor_name?: string;
          after?: Json | null;
          at?: string;
          before?: Json | null;
          id?: never;
          row_id?: string | null;
          table_name?: string;
        };
        Relationships: [];
      };
      bank_statement_lines: {
        Row: {
          account: string;
          amount_egp: number;
          description: string | null;
          explained_at: string | null;
          explained_by_name: string | null;
          explanation: string | null;
          fingerprint: string;
          id: string;
          line_no: number;
          match_kind: string | null;
          matched_at: string | null;
          matched_by_name: string | null;
          matched_entry_id: string | null;
          raw: NonNullable<Json>;
          reference: string | null;
          statement_id: string;
          tx_date: string;
        };
        ComputedFields: never;
        Insert: {
          account: string;
          amount_egp: number;
          description?: string | null;
          explained_at?: string | null;
          explained_by_name?: string | null;
          explanation?: string | null;
          fingerprint: string;
          id?: string;
          line_no: number;
          match_kind?: string | null;
          matched_at?: string | null;
          matched_by_name?: string | null;
          matched_entry_id?: string | null;
          raw?: NonNullable<Json>;
          reference?: string | null;
          statement_id: string;
          tx_date: string;
        };
        Update: {
          account?: string;
          amount_egp?: number;
          description?: string | null;
          explained_at?: string | null;
          explained_by_name?: string | null;
          explanation?: string | null;
          fingerprint?: string;
          id?: string;
          line_no?: number;
          match_kind?: string | null;
          matched_at?: string | null;
          matched_by_name?: string | null;
          matched_entry_id?: string | null;
          raw?: NonNullable<Json>;
          reference?: string | null;
          statement_id?: string;
          tx_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bank_statement_lines_matched_entry_id_fkey';
            columns: ['matched_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'bank_statement_lines_matched_entry_id_fkey';
            columns: ['matched_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bank_statement_lines_matched_entry_id_fkey';
            columns: ['matched_entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'bank_statement_lines_statement_id_fkey';
            columns: ['statement_id'];
            isOneToOne: false;
            referencedRelation: 'bank_statements';
            referencedColumns: ['id'];
          },
        ];
      };
      bank_statements: {
        Row: {
          account: string;
          code: string;
          date_from: string | null;
          date_to: string | null;
          file_name: string;
          id: string;
          lines_added: number;
          lines_skipped: number;
          uploaded_at: string;
          uploaded_by: string | null;
          uploaded_by_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          account: string;
          code?: string;
          date_from?: string | null;
          date_to?: string | null;
          file_name: string;
          id?: string;
          lines_added?: number;
          lines_skipped?: number;
          uploaded_at?: string;
          uploaded_by?: string | null;
          uploaded_by_name?: string | null;
        };
        Update: {
          account?: string;
          code?: string;
          date_from?: string | null;
          date_to?: string | null;
          file_name?: string;
          id?: string;
          lines_added?: number;
          lines_skipped?: number;
          uploaded_at?: string;
          uploaded_by?: string | null;
          uploaded_by_name?: string | null;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          created_at: string;
          direct_customer_pct: number;
          discount_max_pct: number;
          discount_min_pct: number;
          id: string;
          is_active: boolean;
          link_customer_pct: number;
          link_platform_pct: number;
          name_ar: string;
          name_en: string | null;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          direct_customer_pct?: number;
          discount_max_pct?: number;
          discount_min_pct?: number;
          id: string;
          is_active?: boolean;
          link_customer_pct?: number;
          link_platform_pct?: number;
          name_ar: string;
          name_en?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          direct_customer_pct?: number;
          discount_max_pct?: number;
          discount_min_pct?: number;
          id?: string;
          is_active?: boolean;
          link_customer_pct?: number;
          link_platform_pct?: number;
          name_ar?: string;
          name_en?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      category_commission_rates: {
        Row: {
          category_id: string;
          rate_pct: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          rate_pct?: number;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          rate_pct?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'category_commission_rates_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: true;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      commission_campaigns: {
        Row: {
          category_id: string;
          code: string;
          created_at: string;
          ends_at: string;
          extra_rate_pct: number;
          id: string;
          is_active: boolean;
          name_ar: string;
          starts_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          code: string;
          created_at?: string;
          ends_at: string;
          extra_rate_pct?: number;
          id?: string;
          is_active?: boolean;
          name_ar: string;
          starts_at: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          code?: string;
          created_at?: string;
          ends_at?: string;
          extra_rate_pct?: number;
          id?: string;
          is_active?: boolean;
          name_ar?: string;
          starts_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'commission_campaigns_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      commission_change_log: {
        Row: {
          created_at: string;
          id: string;
          what: string;
          who: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          what: string;
          who?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          what?: string;
          who?: string;
        };
        Relationships: [];
      };
      commission_eligibility: {
        Row: {
          is_enabled: boolean;
          is_locked: boolean;
          key: string;
          label_ar: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          is_enabled?: boolean;
          is_locked?: boolean;
          key: string;
          label_ar: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          is_enabled?: boolean;
          is_locked?: boolean;
          key?: string;
          label_ar?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      commission_settings: {
        Row: {
          attr_days: number;
          default_rate: number;
          hold_days: number;
          id: string;
          min_withdraw_egp: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attr_days?: number;
          default_rate?: number;
          hold_days?: number;
          id?: string;
          min_withdraw_egp?: number;
          updated_at?: string;
        };
        Update: {
          attr_days?: number;
          default_rate?: number;
          hold_days?: number;
          id?: string;
          min_withdraw_egp?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          created_at: string;
          full_name: string;
          id: string;
          phone: string;
          phone_verified_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name: string;
          id: string;
          phone: string;
          phone_verified_at?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          full_name?: string;
          id?: string;
          phone?: string;
          phone_verified_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      expenses: {
        Row: {
          amount_egp: number;
          category: string;
          code: string;
          created_at: string;
          created_by: string | null;
          created_by_name: string | null;
          description: string;
          entry_id: string | null;
          id: string;
          paid_from: string;
          reference: string | null;
          reversal_entry_id: string | null;
          reverse_reason: string | null;
          reversed_at: string | null;
          reversed_by_name: string | null;
          spent_on: string;
        };
        ComputedFields: never;
        Insert: {
          amount_egp: number;
          category: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          created_by_name?: string | null;
          description: string;
          entry_id?: string | null;
          id?: string;
          paid_from: string;
          reference?: string | null;
          reversal_entry_id?: string | null;
          reverse_reason?: string | null;
          reversed_at?: string | null;
          reversed_by_name?: string | null;
          spent_on: string;
        };
        Update: {
          amount_egp?: number;
          category?: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          created_by_name?: string | null;
          description?: string;
          entry_id?: string | null;
          id?: string;
          paid_from?: string;
          reference?: string | null;
          reversal_entry_id?: string | null;
          reverse_reason?: string | null;
          reversed_at?: string | null;
          reversed_by_name?: string | null;
          spent_on?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'expenses_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'expenses_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'expenses_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'expenses_reversal_entry_id_fkey';
            columns: ['reversal_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'expenses_reversal_entry_id_fkey';
            columns: ['reversal_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'expenses_reversal_entry_id_fkey';
            columns: ['reversal_entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
        ];
      };
      finance_ledger: {
        Row: {
          amount_egp: number;
          created_at: string;
          direction: string;
          id: string;
          method: string | null;
          party: string | null;
          ref_code: string | null;
          tx_code: string;
          tx_date: string;
          tx_type: string;
        };
        ComputedFields: never;
        Insert: {
          amount_egp: number;
          created_at?: string;
          direction: string;
          id?: string;
          method?: string | null;
          party?: string | null;
          ref_code?: string | null;
          tx_code: string;
          tx_date: string;
          tx_type: string;
        };
        Update: {
          amount_egp?: number;
          created_at?: string;
          direction?: string;
          id?: string;
          method?: string | null;
          party?: string | null;
          ref_code?: string | null;
          tx_code?: string;
          tx_date?: string;
          tx_type?: string;
        };
        Relationships: [];
      };
      finance_month_closes: {
        Row: {
          checklist: NonNullable<Json>;
          closed_at: string;
          closed_by: string | null;
          closed_by_name: string | null;
          id: string;
          month: string;
          note: string | null;
          reopen_reason: string | null;
          reopened_at: string | null;
          reopened_by_name: string | null;
          snapshot: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          checklist: NonNullable<Json>;
          closed_at?: string;
          closed_by?: string | null;
          closed_by_name?: string | null;
          id?: string;
          month: string;
          note?: string | null;
          reopen_reason?: string | null;
          reopened_at?: string | null;
          reopened_by_name?: string | null;
          snapshot: NonNullable<Json>;
        };
        Update: {
          checklist?: NonNullable<Json>;
          closed_at?: string;
          closed_by?: string | null;
          closed_by_name?: string | null;
          id?: string;
          month?: string;
          note?: string | null;
          reopen_reason?: string | null;
          reopened_at?: string | null;
          reopened_by_name?: string | null;
          snapshot?: NonNullable<Json>;
        };
        Relationships: [];
      };
      finance_months: {
        Row: {
          affiliate_expense: number;
          cogs: number;
          gateway_fees: number;
          gmv: number;
          gross_profit: number;
          id: string;
          is_mtd: boolean;
          label_ar: string;
          marketplace_fee: number;
          merchant_sales: number;
          month_index: number;
          net_profit: number;
          net_revenue: number;
          opex: number;
          orders_count: number;
          own_sales: number;
          payables: number;
          refunds: number;
          sub_affiliate: number;
          sub_merchant: number;
        };
        ComputedFields: never;
        Insert: {
          affiliate_expense: number;
          cogs: number;
          gateway_fees: number;
          gmv: number;
          gross_profit: number;
          id: string;
          is_mtd?: boolean;
          label_ar: string;
          marketplace_fee: number;
          merchant_sales: number;
          month_index: number;
          net_profit: number;
          net_revenue: number;
          opex: number;
          orders_count?: number;
          own_sales: number;
          payables: number;
          refunds: number;
          sub_affiliate: number;
          sub_merchant: number;
        };
        Update: {
          affiliate_expense?: number;
          cogs?: number;
          gateway_fees?: number;
          gmv?: number;
          gross_profit?: number;
          id?: string;
          is_mtd?: boolean;
          label_ar?: string;
          marketplace_fee?: number;
          merchant_sales?: number;
          month_index?: number;
          net_profit?: number;
          net_revenue?: number;
          opex?: number;
          orders_count?: number;
          own_sales?: number;
          payables?: number;
          refunds?: number;
          sub_affiliate?: number;
          sub_merchant?: number;
        };
        Relationships: [];
      };
      finance_recon: {
        Row: {
          created_at: string;
          diff_egp: number;
          gateway_egp: number;
          id: string;
          ledger_egp: number;
          note: string | null;
          recon_date: string;
          source: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          diff_egp?: number;
          gateway_egp: number;
          id?: string;
          ledger_egp: number;
          note?: string | null;
          recon_date: string;
          source: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          diff_egp?: number;
          gateway_egp?: number;
          id?: string;
          ledger_egp?: number;
          note?: string | null;
          recon_date?: string;
          source?: string;
          status?: string;
        };
        Relationships: [];
      };
      governorates: {
        Row: {
          bulky_surcharge_egp: number | null;
          delivery_days_max: number | null;
          delivery_days_min: number | null;
          id: string;
          is_open: boolean;
          name_ar: string;
          shipping_base_egp: number | null;
          shipping_extra_kg_egp: number | null;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bulky_surcharge_egp?: number | null;
          delivery_days_max?: number | null;
          delivery_days_min?: number | null;
          id: string;
          is_open?: boolean;
          name_ar: string;
          shipping_base_egp?: number | null;
          shipping_extra_kg_egp?: number | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          bulky_surcharge_egp?: number | null;
          delivery_days_max?: number | null;
          delivery_days_min?: number | null;
          id?: string;
          is_open?: boolean;
          name_ar?: string;
          shipping_base_egp?: number | null;
          shipping_extra_kg_egp?: number | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      home_banners: {
        Row: {
          bg_color: string;
          brand_ar: string;
          created_at: string;
          cta_ar: string;
          ends_at: string | null;
          id: string;
          image_url: string;
          is_active: boolean;
          link_type: string;
          link_value: string | null;
          price_label_ar: string | null;
          sort_order: number;
          starts_at: string | null;
          subtitle_ar: string | null;
          title_ar: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bg_color?: string;
          brand_ar: string;
          created_at?: string;
          cta_ar?: string;
          ends_at?: string | null;
          id?: string;
          image_url: string;
          is_active?: boolean;
          link_type?: string;
          link_value?: string | null;
          price_label_ar?: string | null;
          sort_order?: number;
          starts_at?: string | null;
          subtitle_ar?: string | null;
          title_ar: string;
          updated_at?: string;
        };
        Update: {
          bg_color?: string;
          brand_ar?: string;
          created_at?: string;
          cta_ar?: string;
          ends_at?: string | null;
          id?: string;
          image_url?: string;
          is_active?: boolean;
          link_type?: string;
          link_value?: string | null;
          price_label_ar?: string | null;
          sort_order?: number;
          starts_at?: string | null;
          subtitle_ar?: string | null;
          title_ar?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      home_featured: {
        Row: {
          created_at: string;
          id: string;
          image_url: string | null;
          is_active: boolean;
          label_ar: string;
          product_id: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          label_ar: string;
          product_id: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          label_ar?: string;
          product_id?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'home_featured_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      ledger_accounts: {
        Row: {
          code: string;
          kind: string;
          name_ar: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          kind: string;
          name_ar: string;
          sort_order?: number;
        };
        Update: {
          code?: string;
          kind?: string;
          name_ar?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      ledger_entries: {
        Row: {
          code: string;
          entry_date: string;
          id: string;
          kind: string;
          memo: string | null;
          order_id: string | null;
          posted_at: string;
          posted_by: string | null;
          posted_by_name: string | null;
          return_id: string | null;
          reverses_id: string | null;
          source_id: string | null;
          source_type: string | null;
        };
        ComputedFields: never;
        Insert: {
          code?: string;
          entry_date?: string;
          id?: string;
          kind: string;
          memo?: string | null;
          order_id?: string | null;
          posted_at?: string;
          posted_by?: string | null;
          posted_by_name?: string | null;
          return_id?: string | null;
          reverses_id?: string | null;
          source_id?: string | null;
          source_type?: string | null;
        };
        Update: {
          code?: string;
          entry_date?: string;
          id?: string;
          kind?: string;
          memo?: string | null;
          order_id?: string | null;
          posted_at?: string;
          posted_by?: string | null;
          posted_by_name?: string | null;
          return_id?: string | null;
          reverses_id?: string | null;
          source_id?: string | null;
          source_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ledger_entries_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_return_id_fkey';
            columns: ['return_id'];
            isOneToOne: false;
            referencedRelation: 'order_returns';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_reverses_id_fkey';
            columns: ['reverses_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'ledger_entries_reverses_id_fkey';
            columns: ['reverses_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_entries_reverses_id_fkey';
            columns: ['reverses_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
        ];
      };
      ledger_lines: {
        Row: {
          account: string;
          affiliate_id: string | null;
          credit: number;
          debit: number;
          entry_id: string;
          id: number;
          merchant_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          account: string;
          affiliate_id?: string | null;
          credit?: number;
          debit?: number;
          entry_id: string;
          id?: number;
          merchant_id?: string | null;
        };
        Update: {
          account?: string;
          affiliate_id?: string | null;
          credit?: number;
          debit?: number;
          entry_id?: string;
          id?: number;
          merchant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ledger_lines_account_fkey';
            columns: ['account'];
            isOneToOne: false;
            referencedRelation: 'ledger_accounts';
            referencedColumns: ['code'];
          },
          {
            foreignKeyName: 'ledger_lines_account_fkey';
            columns: ['account'];
            isOneToOne: false;
            referencedRelation: 'ledger_balances';
            referencedColumns: ['account'];
          },
          {
            foreignKeyName: 'ledger_lines_affiliate_id_fkey';
            columns: ['affiliate_id'];
            isOneToOne: false;
            referencedRelation: 'affiliates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_lines_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'ledger_lines_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_lines_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'ledger_lines_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_storefronts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_lines_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
        ];
      };
      link_clicks: {
        Row: {
          clicked_at: string;
          customer_id: string | null;
          id: string;
          ip_hash: string | null;
          is_duplicate: boolean;
          is_self: boolean;
          link_id: string;
          ua_hash: string | null;
          visitor_hash: string;
        };
        ComputedFields: never;
        Insert: {
          clicked_at?: string;
          customer_id?: string | null;
          id?: string;
          ip_hash?: string | null;
          is_duplicate?: boolean;
          is_self?: boolean;
          link_id: string;
          ua_hash?: string | null;
          visitor_hash: string;
        };
        Update: {
          clicked_at?: string;
          customer_id?: string | null;
          id?: string;
          ip_hash?: string | null;
          is_duplicate?: boolean;
          is_self?: boolean;
          link_id?: string;
          ua_hash?: string | null;
          visitor_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'link_clicks_link_id_fkey';
            columns: ['link_id'];
            isOneToOne: false;
            referencedRelation: 'affiliate_links';
            referencedColumns: ['id'];
          },
        ];
      };
      merchant_document_kinds: {
        Row: {
          applies_to: string;
          due: string;
          hint_ar: string | null;
          is_active: boolean;
          kind: string;
          name_ar: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          applies_to: string;
          due: string;
          hint_ar?: string | null;
          is_active?: boolean;
          kind: string;
          name_ar: string;
          sort_order?: number;
        };
        Update: {
          applies_to?: string;
          due?: string;
          hint_ar?: string | null;
          is_active?: boolean;
          kind?: string;
          name_ar?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      merchant_documents: {
        Row: {
          file_name: string;
          id: string;
          kind: string;
          merchant_id: string;
          path: string;
          reject_reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          reviewed_by_name: string | null;
          status: string;
          uploaded_at: string;
        };
        ComputedFields: never;
        Insert: {
          file_name: string;
          id?: string;
          kind: string;
          merchant_id: string;
          path: string;
          reject_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_by_name?: string | null;
          status?: string;
          uploaded_at?: string;
        };
        Update: {
          file_name?: string;
          id?: string;
          kind?: string;
          merchant_id?: string;
          path?: string;
          reject_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewed_by_name?: string | null;
          status?: string;
          uploaded_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'merchant_documents_kind_fkey';
            columns: ['kind'];
            isOneToOne: false;
            referencedRelation: 'merchant_document_kinds';
            referencedColumns: ['kind'];
          },
          {
            foreignKeyName: 'merchant_documents_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_storefronts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchant_documents_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
        ];
      };
      merchant_settlement_entries: {
        Row: {
          amount: number;
          entry_id: string;
          merchant_id: string;
          settlement_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          entry_id: string;
          merchant_id: string;
          settlement_id: string;
        };
        Update: {
          amount?: number;
          entry_id?: string;
          merchant_id?: string;
          settlement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'merchant_settlement_entries_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'merchant_settlement_entries_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchant_settlement_entries_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'merchant_settlement_entries_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_storefronts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchant_settlement_entries_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchant_settlement_entries_settlement_id_fkey';
            columns: ['settlement_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_settlements';
            referencedColumns: ['id'];
          },
        ];
      };
      merchant_settlements: {
        Row: {
          code: string;
          created_at: string;
          entries_count: number;
          fee_egp: number;
          gross_egp: number;
          id: string;
          legacy: boolean;
          merchant_id: string | null;
          merchant_name: string;
          net_egp: number;
          paid_by: string | null;
          paid_by_name: string | null;
          payout_account: string | null;
          payout_entry_id: string | null;
          payout_method: string | null;
          payout_reference: string | null;
          period_label: string;
          refund_egp: number;
          seq_no: number | null;
          settled_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          entries_count?: number;
          fee_egp: number;
          gross_egp: number;
          id?: string;
          legacy?: boolean;
          merchant_id?: string | null;
          merchant_name: string;
          net_egp: number;
          paid_by?: string | null;
          paid_by_name?: string | null;
          payout_account?: string | null;
          payout_entry_id?: string | null;
          payout_method?: string | null;
          payout_reference?: string | null;
          period_label: string;
          refund_egp?: number;
          seq_no?: number | null;
          settled_at?: string | null;
          status?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          entries_count?: number;
          fee_egp?: number;
          gross_egp?: number;
          id?: string;
          legacy?: boolean;
          merchant_id?: string | null;
          merchant_name?: string;
          net_egp?: number;
          paid_by?: string | null;
          paid_by_name?: string | null;
          payout_account?: string | null;
          payout_entry_id?: string | null;
          payout_method?: string | null;
          payout_reference?: string | null;
          period_label?: string;
          refund_egp?: number;
          seq_no?: number | null;
          settled_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'merchant_settlements_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_storefronts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchant_settlements_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchant_settlements_payout_entry_id_fkey';
            columns: ['payout_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'merchant_settlements_payout_entry_id_fkey';
            columns: ['payout_entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchant_settlements_payout_entry_id_fkey';
            columns: ['payout_entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
        ];
      };
      merchants: {
        Row: {
          account_id: string | null;
          area: string | null;
          auth_user_id: string | null;
          business_kind: string | null;
          category_id: string | null;
          city: string | null;
          contact_name: string | null;
          cr_number: string | null;
          created_at: string;
          docs_due_at: string | null;
          documents: string[];
          email: string | null;
          free_trial_ends: string | null;
          free_trial_no: number | null;
          governorate: string | null;
          id: string;
          legal_name: string | null;
          marketplace_fee_pct: number;
          national_id_masked: string | null;
          notes: string | null;
          payout_account: string | null;
          payout_account_masked: string | null;
          payout_method: string | null;
          phone: string | null;
          phone_hash: string | null;
          pickup_address: string | null;
          rejection_reason: string | null;
          requested_package_id: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database['public']['Enums']['merchant_status'];
          store_name: string;
          tax_id_masked: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          area?: string | null;
          auth_user_id?: string | null;
          business_kind?: string | null;
          category_id?: string | null;
          city?: string | null;
          contact_name?: string | null;
          cr_number?: string | null;
          created_at?: string;
          docs_due_at?: string | null;
          documents?: string[];
          email?: string | null;
          free_trial_ends?: string | null;
          free_trial_no?: number | null;
          governorate?: string | null;
          id?: string;
          legal_name?: string | null;
          marketplace_fee_pct?: number;
          national_id_masked?: string | null;
          notes?: string | null;
          payout_account?: string | null;
          payout_account_masked?: string | null;
          payout_method?: string | null;
          phone?: string | null;
          phone_hash?: string | null;
          pickup_address?: string | null;
          rejection_reason?: string | null;
          requested_package_id?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database['public']['Enums']['merchant_status'];
          store_name: string;
          tax_id_masked?: string | null;
          updated_at?: string;
        };
        Update: {
          account_id?: string | null;
          area?: string | null;
          auth_user_id?: string | null;
          business_kind?: string | null;
          category_id?: string | null;
          city?: string | null;
          contact_name?: string | null;
          cr_number?: string | null;
          created_at?: string;
          docs_due_at?: string | null;
          documents?: string[];
          email?: string | null;
          free_trial_ends?: string | null;
          free_trial_no?: number | null;
          governorate?: string | null;
          id?: string;
          legal_name?: string | null;
          marketplace_fee_pct?: number;
          national_id_masked?: string | null;
          notes?: string | null;
          payout_account?: string | null;
          payout_account_masked?: string | null;
          payout_method?: string | null;
          phone?: string | null;
          phone_hash?: string | null;
          pickup_address?: string | null;
          rejection_reason?: string | null;
          requested_package_id?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database['public']['Enums']['merchant_status'];
          store_name?: string;
          tax_id_masked?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'merchants_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchants_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'merchants_requested_package_id_fkey';
            columns: ['requested_package_id'];
            isOneToOne: false;
            referencedRelation: 'subscription_packages';
            referencedColumns: ['id'];
          },
        ];
      };
      order_events: {
        Row: {
          actor_id: string | null;
          actor_kind: string;
          actor_name: string;
          at: string;
          id: number;
          note: string | null;
          order_id: string;
          payment_status: string;
          status: Database['public']['Enums']['order_status'];
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          actor_kind: string;
          actor_name: string;
          at?: string;
          id?: never;
          note?: string | null;
          order_id: string;
          payment_status: string;
          status: Database['public']['Enums']['order_status'];
        };
        Update: {
          actor_id?: string | null;
          actor_kind?: string;
          actor_name?: string;
          at?: string;
          id?: never;
          note?: string | null;
          order_id?: string;
          payment_status?: string;
          status?: Database['public']['Enums']['order_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'order_events_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
        ];
      };
      order_items: {
        Row: {
          affiliate_id: string | null;
          affiliate_link_id: string | null;
          affiliate_pct: number | null;
          category_id: string | null;
          charged_weight_kg: number | null;
          color_index: number | null;
          commission_egp: number | null;
          created_at: string;
          id: string;
          line_total_egp: number | null;
          link_click_id: string | null;
          link_customer_pct: number | null;
          link_platform_pct: number | null;
          list_price_egp: number | null;
          merchant_id: string | null;
          options_ar: string | null;
          order_id: string;
          owner_type: string | null;
          product_id: string | null;
          product_name_ar: string;
          qty: number;
          seller_price_egp: number | null;
          size_index: number | null;
          status: Database['public']['Enums']['order_status'];
          unit_cost_egp: number | null;
          unit_price_egp: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          affiliate_id?: string | null;
          affiliate_link_id?: string | null;
          affiliate_pct?: number | null;
          category_id?: string | null;
          charged_weight_kg?: number | null;
          color_index?: number | null;
          commission_egp?: number | null;
          created_at?: string;
          id?: string;
          line_total_egp?: number | null;
          link_click_id?: string | null;
          link_customer_pct?: number | null;
          link_platform_pct?: number | null;
          list_price_egp?: number | null;
          merchant_id?: string | null;
          options_ar?: string | null;
          order_id: string;
          owner_type?: string | null;
          product_id?: string | null;
          product_name_ar: string;
          qty?: number;
          seller_price_egp?: number | null;
          size_index?: number | null;
          status?: Database['public']['Enums']['order_status'];
          unit_cost_egp?: number | null;
          unit_price_egp: number;
          updated_at?: string;
        };
        Update: {
          affiliate_id?: string | null;
          affiliate_link_id?: string | null;
          affiliate_pct?: number | null;
          category_id?: string | null;
          charged_weight_kg?: number | null;
          color_index?: number | null;
          commission_egp?: number | null;
          created_at?: string;
          id?: string;
          line_total_egp?: number | null;
          link_click_id?: string | null;
          link_customer_pct?: number | null;
          link_platform_pct?: number | null;
          list_price_egp?: number | null;
          merchant_id?: string | null;
          options_ar?: string | null;
          order_id?: string;
          owner_type?: string | null;
          product_id?: string | null;
          product_name_ar?: string;
          qty?: number;
          seller_price_egp?: number | null;
          size_index?: number | null;
          status?: Database['public']['Enums']['order_status'];
          unit_cost_egp?: number | null;
          unit_price_egp?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'order_items_affiliate_id_fkey';
            columns: ['affiliate_id'];
            isOneToOne: false;
            referencedRelation: 'affiliates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_affiliate_link_id_fkey';
            columns: ['affiliate_link_id'];
            isOneToOne: false;
            referencedRelation: 'affiliate_links';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_link_click_id_fkey';
            columns: ['link_click_id'];
            isOneToOne: false;
            referencedRelation: 'link_clicks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_storefronts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_items_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      order_return_items: {
        Row: {
          order_item_id: string;
          qty: number;
          return_id: string;
          unit_price_egp: number;
        };
        ComputedFields: never;
        Insert: {
          order_item_id: string;
          qty: number;
          return_id: string;
          unit_price_egp: number;
        };
        Update: {
          order_item_id?: string;
          qty?: number;
          return_id?: string;
          unit_price_egp?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'order_return_items_order_item_id_fkey';
            columns: ['order_item_id'];
            isOneToOne: false;
            referencedRelation: 'order_items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_return_items_return_id_fkey';
            columns: ['return_id'];
            isOneToOne: false;
            referencedRelation: 'order_returns';
            referencedColumns: ['id'];
          },
        ];
      };
      order_returns: {
        Row: {
          approved_at: string | null;
          cancelled_at: string | null;
          code: string;
          customer_id: string;
          details: string | null;
          handled_by_name: string | null;
          id: string;
          items_egp: number;
          order_id: string;
          pickup_courier: string | null;
          pickup_tracking: string | null;
          reason: string;
          received_at: string | null;
          refund_egp: number;
          refund_method: string;
          refund_reference: string | null;
          refund_to: string;
          refunded_at: string | null;
          refunded_by: string | null;
          refunded_by_name: string | null;
          reject_reason: string | null;
          rejected_at: string | null;
          requested_at: string;
          restocked: boolean | null;
          return_fee_egp: number;
          service_fee_refund_egp: number;
          shipping_refund_egp: number;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          cancelled_at?: string | null;
          code?: string;
          customer_id: string;
          details?: string | null;
          handled_by_name?: string | null;
          id?: string;
          items_egp: number;
          order_id: string;
          pickup_courier?: string | null;
          pickup_tracking?: string | null;
          reason: string;
          received_at?: string | null;
          refund_egp: number;
          refund_method: string;
          refund_reference?: string | null;
          refund_to: string;
          refunded_at?: string | null;
          refunded_by?: string | null;
          refunded_by_name?: string | null;
          reject_reason?: string | null;
          rejected_at?: string | null;
          requested_at?: string;
          restocked?: boolean | null;
          return_fee_egp?: number;
          service_fee_refund_egp?: number;
          shipping_refund_egp?: number;
          status?: string;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          cancelled_at?: string | null;
          code?: string;
          customer_id?: string;
          details?: string | null;
          handled_by_name?: string | null;
          id?: string;
          items_egp?: number;
          order_id?: string;
          pickup_courier?: string | null;
          pickup_tracking?: string | null;
          reason?: string;
          received_at?: string | null;
          refund_egp?: number;
          refund_method?: string;
          refund_reference?: string | null;
          refund_to?: string;
          refunded_at?: string | null;
          refunded_by?: string | null;
          refunded_by_name?: string | null;
          reject_reason?: string | null;
          rejected_at?: string | null;
          requested_at?: string;
          restocked?: boolean | null;
          return_fee_egp?: number;
          service_fee_refund_egp?: number;
          shipping_refund_egp?: number;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'order_returns_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'order_returns_order_id_fkey';
            columns: ['order_id'];
            isOneToOne: false;
            referencedRelation: 'orders';
            referencedColumns: ['id'];
          },
        ];
      };
      orders: {
        Row: {
          affiliate_code: string | null;
          cancel_reason: string | null;
          cancelled_at: string | null;
          charged_weight_kg: number | null;
          code: string;
          confirmed_at: string | null;
          courier_name: string | null;
          created_at: string;
          customer_id: string | null;
          customer_name: string;
          delivered_at: string | null;
          delivery_days_max: number | null;
          delivery_days_min: number | null;
          discount_egp: number;
          governorate: string;
          governorate_id: string | null;
          id: string;
          list_total_egp: number | null;
          notes: string | null;
          payment_confirmed_at: string | null;
          payment_confirmed_by: string | null;
          payment_confirmed_by_name: string | null;
          payment_due_at: string | null;
          payment_method: Database['public']['Enums']['payment_method'];
          payment_reference: string | null;
          payment_rejected_reason: string | null;
          payment_status: string;
          payment_submitted_at: string | null;
          processing_at: string | null;
          refund_reference: string | null;
          refunded_at: string | null;
          refunded_by: string | null;
          refunded_by_name: string | null;
          request_id: string | null;
          service_fee_egp: number;
          service_fee_pct: number;
          shipped_at: string | null;
          shipping_address: Json | null;
          shipping_fee_egp: number;
          status: Database['public']['Enums']['order_status'];
          subtotal_egp: number;
          total_egp: number;
          tracking_number: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          affiliate_code?: string | null;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          charged_weight_kg?: number | null;
          code: string;
          confirmed_at?: string | null;
          courier_name?: string | null;
          created_at?: string;
          customer_id?: string | null;
          customer_name: string;
          delivered_at?: string | null;
          delivery_days_max?: number | null;
          delivery_days_min?: number | null;
          discount_egp?: number;
          governorate: string;
          governorate_id?: string | null;
          id?: string;
          list_total_egp?: number | null;
          notes?: string | null;
          payment_confirmed_at?: string | null;
          payment_confirmed_by?: string | null;
          payment_confirmed_by_name?: string | null;
          payment_due_at?: string | null;
          payment_method?: Database['public']['Enums']['payment_method'];
          payment_reference?: string | null;
          payment_rejected_reason?: string | null;
          payment_status?: string;
          payment_submitted_at?: string | null;
          processing_at?: string | null;
          refund_reference?: string | null;
          refunded_at?: string | null;
          refunded_by?: string | null;
          refunded_by_name?: string | null;
          request_id?: string | null;
          service_fee_egp?: number;
          service_fee_pct?: number;
          shipped_at?: string | null;
          shipping_address?: Json | null;
          shipping_fee_egp?: number;
          status?: Database['public']['Enums']['order_status'];
          subtotal_egp?: number;
          total_egp?: number;
          tracking_number?: string | null;
          updated_at?: string;
        };
        Update: {
          affiliate_code?: string | null;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          charged_weight_kg?: number | null;
          code?: string;
          confirmed_at?: string | null;
          courier_name?: string | null;
          created_at?: string;
          customer_id?: string | null;
          customer_name?: string;
          delivered_at?: string | null;
          delivery_days_max?: number | null;
          delivery_days_min?: number | null;
          discount_egp?: number;
          governorate?: string;
          governorate_id?: string | null;
          id?: string;
          list_total_egp?: number | null;
          notes?: string | null;
          payment_confirmed_at?: string | null;
          payment_confirmed_by?: string | null;
          payment_confirmed_by_name?: string | null;
          payment_due_at?: string | null;
          payment_method?: Database['public']['Enums']['payment_method'];
          payment_reference?: string | null;
          payment_rejected_reason?: string | null;
          payment_status?: string;
          payment_submitted_at?: string | null;
          processing_at?: string | null;
          refund_reference?: string | null;
          refunded_at?: string | null;
          refunded_by?: string | null;
          refunded_by_name?: string | null;
          request_id?: string | null;
          service_fee_egp?: number;
          service_fee_pct?: number;
          shipped_at?: string | null;
          shipping_address?: Json | null;
          shipping_fee_egp?: number;
          status?: Database['public']['Enums']['order_status'];
          subtotal_egp?: number;
          total_egp?: number;
          tracking_number?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'orders_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orders_governorate_id_fkey';
            columns: ['governorate_id'];
            isOneToOne: false;
            referencedRelation: 'governorates';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_settings: {
        Row: {
          commission_release_extra_days: number;
          id: string;
          instapay_address: string | null;
          manual_payment_confirm_orders: number;
          max_unpaid_orders: number;
          merchant_docs_grace_days: number;
          merchant_free_trial_count: number;
          merchant_free_trial_months: number;
          payment_hold_hours: number;
          return_shipping_fee_egp: number;
          return_window_days: number;
          service_fee_pct: number;
          updated_at: string;
          volumetric_divisor: number;
          wallet_number: string | null;
        };
        ComputedFields: never;
        Insert: {
          commission_release_extra_days?: number;
          id?: string;
          instapay_address?: string | null;
          manual_payment_confirm_orders?: number;
          max_unpaid_orders?: number;
          merchant_docs_grace_days?: number;
          merchant_free_trial_count?: number;
          merchant_free_trial_months?: number;
          payment_hold_hours?: number;
          return_shipping_fee_egp?: number;
          return_window_days?: number;
          service_fee_pct?: number;
          updated_at?: string;
          volumetric_divisor?: number;
          wallet_number?: string | null;
        };
        Update: {
          commission_release_extra_days?: number;
          id?: string;
          instapay_address?: string | null;
          manual_payment_confirm_orders?: number;
          max_unpaid_orders?: number;
          merchant_docs_grace_days?: number;
          merchant_free_trial_count?: number;
          merchant_free_trial_months?: number;
          payment_hold_hours?: number;
          return_shipping_fee_egp?: number;
          return_window_days?: number;
          service_fee_pct?: number;
          updated_at?: string;
          volumetric_divisor?: number;
          wallet_number?: string | null;
        };
        Relationships: [];
      };
      product_media: {
        Row: {
          alt_ar: string | null;
          color_hex: string | null;
          created_at: string;
          id: string;
          product_id: string;
          sort_order: number;
          url: string;
          view: string | null;
        };
        ComputedFields: never;
        Insert: {
          alt_ar?: string | null;
          color_hex?: string | null;
          created_at?: string;
          id?: string;
          product_id: string;
          sort_order?: number;
          url: string;
          view?: string | null;
        };
        Update: {
          alt_ar?: string | null;
          color_hex?: string | null;
          created_at?: string;
          id?: string;
          product_id?: string;
          sort_order?: number;
          url?: string;
          view?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'product_media_product_id_fkey';
            columns: ['product_id'];
            isOneToOne: false;
            referencedRelation: 'products';
            referencedColumns: ['id'];
          },
        ];
      };
      products: {
        Row: {
          badge_ar: string | null;
          brand: string | null;
          category_id: string;
          colors: NonNullable<Json>;
          commission_rate: number | null;
          compare_at_price_egp: number | null;
          cost_egp: number | null;
          created_at: string;
          created_by: string | null;
          default_size_index: number | null;
          description_ar: string | null;
          discount_pct: number | null;
          fast_delivery: boolean;
          flash_deal_rank: number | null;
          free_shipping: boolean;
          height_cm: number | null;
          highlights_ar: string[];
          id: string;
          is_hidden: boolean;
          is_paused: boolean;
          length_cm: number | null;
          merchant_account_id: string | null;
          merchant_id: string | null;
          name_ar: string;
          name_en: string | null;
          owner_type: Database['public']['Enums']['product_owner_type'];
          price_egp: number;
          rating: number | null;
          rejection_reason: string | null;
          reviewed_at: string | null;
          reviews_count: number;
          search_growth_pct: number | null;
          seller_price_egp: number | null;
          shipping_type: string | null;
          sizes: NonNullable<Json>;
          slug: string | null;
          sold_count: number;
          specs: NonNullable<Json>;
          status: Database['public']['Enums']['product_status'];
          stock: number;
          submission_code: string | null;
          submitted_at: string | null;
          tags: string[];
          trending_rank: number | null;
          updated_at: string;
          updated_by: string | null;
          weight_kg: number | null;
          width_cm: number | null;
        };
        ComputedFields: never;
        Insert: {
          badge_ar?: string | null;
          brand?: string | null;
          category_id: string;
          colors?: NonNullable<Json>;
          commission_rate?: number | null;
          compare_at_price_egp?: number | null;
          cost_egp?: number | null;
          created_at?: string;
          created_by?: string | null;
          default_size_index?: number | null;
          description_ar?: string | null;
          discount_pct?: number | null;
          fast_delivery?: boolean;
          flash_deal_rank?: number | null;
          free_shipping?: boolean;
          height_cm?: number | null;
          highlights_ar?: string[];
          id?: string;
          is_hidden?: boolean;
          is_paused?: boolean;
          length_cm?: number | null;
          merchant_account_id?: string | null;
          merchant_id?: string | null;
          name_ar: string;
          name_en?: string | null;
          owner_type?: Database['public']['Enums']['product_owner_type'];
          price_egp: number;
          rating?: number | null;
          rejection_reason?: string | null;
          reviewed_at?: string | null;
          reviews_count?: number;
          search_growth_pct?: number | null;
          seller_price_egp?: number | null;
          shipping_type?: string | null;
          sizes?: NonNullable<Json>;
          slug?: string | null;
          sold_count?: number;
          specs?: NonNullable<Json>;
          status?: Database['public']['Enums']['product_status'];
          stock?: number;
          submission_code?: string | null;
          submitted_at?: string | null;
          tags?: string[];
          trending_rank?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          weight_kg?: number | null;
          width_cm?: number | null;
        };
        Update: {
          badge_ar?: string | null;
          brand?: string | null;
          category_id?: string;
          colors?: NonNullable<Json>;
          commission_rate?: number | null;
          compare_at_price_egp?: number | null;
          cost_egp?: number | null;
          created_at?: string;
          created_by?: string | null;
          default_size_index?: number | null;
          description_ar?: string | null;
          discount_pct?: number | null;
          fast_delivery?: boolean;
          flash_deal_rank?: number | null;
          free_shipping?: boolean;
          height_cm?: number | null;
          highlights_ar?: string[];
          id?: string;
          is_hidden?: boolean;
          is_paused?: boolean;
          length_cm?: number | null;
          merchant_account_id?: string | null;
          merchant_id?: string | null;
          name_ar?: string;
          name_en?: string | null;
          owner_type?: Database['public']['Enums']['product_owner_type'];
          price_egp?: number;
          rating?: number | null;
          rejection_reason?: string | null;
          reviewed_at?: string | null;
          reviews_count?: number;
          search_growth_pct?: number | null;
          seller_price_egp?: number | null;
          shipping_type?: string | null;
          sizes?: NonNullable<Json>;
          slug?: string | null;
          sold_count?: number;
          specs?: NonNullable<Json>;
          status?: Database['public']['Enums']['product_status'];
          stock?: number;
          submission_code?: string | null;
          submitted_at?: string | null;
          tags?: string[];
          trending_rank?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          weight_kg?: number | null;
          width_cm?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'products_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'products_merchant_account_id_fkey';
            columns: ['merchant_account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'products_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_storefronts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'products_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
        ];
      };
      recon_entry_notes: {
        Row: {
          account: string;
          entry_id: string;
          note: string;
          noted_at: string;
          noted_by_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          account: string;
          entry_id: string;
          note: string;
          noted_at?: string;
          noted_by_name?: string | null;
        };
        Update: {
          account?: string;
          entry_id?: string;
          note?: string;
          noted_at?: string;
          noted_by_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'recon_entry_notes_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_cash_movements';
            referencedColumns: ['entry_id'];
          },
          {
            foreignKeyName: 'recon_entry_notes_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'ledger_entries';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recon_entry_notes_entry_id_fkey';
            columns: ['entry_id'];
            isOneToOne: false;
            referencedRelation: 'recon_missing_movements';
            referencedColumns: ['entry_id'];
          },
        ];
      };
      statement_formats: {
        Row: {
          account: string;
          mapping: NonNullable<Json>;
          updated_at: string;
          updated_by_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          account: string;
          mapping: NonNullable<Json>;
          updated_at?: string;
          updated_by_name?: string | null;
        };
        Update: {
          account?: string;
          mapping?: NonNullable<Json>;
          updated_at?: string;
          updated_by_name?: string | null;
        };
        Relationships: [];
      };
      subscription_packages: {
        Row: {
          created_at: string;
          days: number;
          fair_use_limit: number | null;
          features: string[];
          id: string;
          is_active: boolean;
          name_ar: string;
          name_en: string;
          party_type: Database['public']['Enums']['party_type'];
          price_egp: number;
          product_limit: number | null;
          tier: number | null;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          days?: number;
          fair_use_limit?: number | null;
          features?: string[];
          id: string;
          is_active?: boolean;
          name_ar: string;
          name_en: string;
          party_type: Database['public']['Enums']['party_type'];
          price_egp: number;
          product_limit?: number | null;
          tier?: number | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          created_at?: string;
          days?: number;
          fair_use_limit?: number | null;
          features?: string[];
          id?: string;
          is_active?: boolean;
          name_ar?: string;
          name_en?: string;
          party_type?: Database['public']['Enums']['party_type'];
          price_egp?: number;
          product_limit?: number | null;
          tier?: number | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      subscription_payments: {
        Row: {
          amount_egp: number;
          created_at: string;
          id: string;
          invoice_code: string;
          kind: Database['public']['Enums']['payment_kind'];
          method: string;
          note: string | null;
          owner_code: string;
          owner_name: string;
          package_name: string;
          paid_at: string;
          party_type: Database['public']['Enums']['party_type'];
          status: Database['public']['Enums']['sub_payment_status'];
          subscription_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_egp: number;
          created_at?: string;
          id?: string;
          invoice_code: string;
          kind?: Database['public']['Enums']['payment_kind'];
          method?: string;
          note?: string | null;
          owner_code: string;
          owner_name: string;
          package_name: string;
          paid_at?: string;
          party_type: Database['public']['Enums']['party_type'];
          status?: Database['public']['Enums']['sub_payment_status'];
          subscription_id?: string | null;
        };
        Update: {
          amount_egp?: number;
          created_at?: string;
          id?: string;
          invoice_code?: string;
          kind?: Database['public']['Enums']['payment_kind'];
          method?: string;
          note?: string | null;
          owner_code?: string;
          owner_name?: string;
          package_name?: string;
          paid_at?: string;
          party_type?: Database['public']['Enums']['party_type'];
          status?: Database['public']['Enums']['sub_payment_status'];
          subscription_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'subscription_payments_subscription_id_fkey';
            columns: ['subscription_id'];
            isOneToOne: false;
            referencedRelation: 'subscriptions';
            referencedColumns: ['id'];
          },
        ];
      };
      subscription_policy: {
        Row: {
          affiliate_grace: number;
          affiliate_links: string;
          downgrade: string;
          id: string;
          merchant_expiry: string;
          merchant_grace: number;
          reminders: number[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          affiliate_grace?: number;
          affiliate_links?: string;
          downgrade?: string;
          id?: string;
          merchant_expiry?: string;
          merchant_grace?: number;
          reminders?: number[];
          updated_at?: string;
        };
        Update: {
          affiliate_grace?: number;
          affiliate_links?: string;
          downgrade?: string;
          id?: string;
          merchant_expiry?: string;
          merchant_grace?: number;
          reminders?: number[];
          updated_at?: string;
        };
        Relationships: [];
      };
      subscription_promos: {
        Row: {
          applies: Database['public']['Enums']['promo_applies'];
          code: string;
          created_at: string;
          ends_at: string;
          is_active: boolean;
          label_ar: string;
          pct: number;
          uses: number;
        };
        ComputedFields: never;
        Insert: {
          applies?: Database['public']['Enums']['promo_applies'];
          code: string;
          created_at?: string;
          ends_at: string;
          is_active?: boolean;
          label_ar: string;
          pct: number;
          uses?: number;
        };
        Update: {
          applies?: Database['public']['Enums']['promo_applies'];
          code?: string;
          created_at?: string;
          ends_at?: string;
          is_active?: boolean;
          label_ar?: string;
          pct?: number;
          uses?: number;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          auto_renew: boolean;
          code: string;
          created_at: string;
          days: number;
          ends_at: string;
          features: string[];
          history: NonNullable<Json>;
          id: string;
          owner_code: string;
          owner_name: string;
          package_id: string;
          package_name: string;
          package_version: number;
          party_type: Database['public']['Enums']['party_type'];
          price_egp: number;
          product_limit: number | null;
          scheduled_package_id: string | null;
          starts_at: string;
          status: Database['public']['Enums']['sub_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto_renew?: boolean;
          code: string;
          created_at?: string;
          days: number;
          ends_at: string;
          features?: string[];
          history?: NonNullable<Json>;
          id?: string;
          owner_code: string;
          owner_name: string;
          package_id: string;
          package_name: string;
          package_version?: number;
          party_type: Database['public']['Enums']['party_type'];
          price_egp: number;
          product_limit?: number | null;
          scheduled_package_id?: string | null;
          starts_at: string;
          status?: Database['public']['Enums']['sub_status'];
          updated_at?: string;
        };
        Update: {
          auto_renew?: boolean;
          code?: string;
          created_at?: string;
          days?: number;
          ends_at?: string;
          features?: string[];
          history?: NonNullable<Json>;
          id?: string;
          owner_code?: string;
          owner_name?: string;
          package_id?: string;
          package_name?: string;
          package_version?: number;
          party_type?: Database['public']['Enums']['party_type'];
          price_egp?: number;
          product_limit?: number | null;
          scheduled_package_id?: string | null;
          starts_at?: string;
          status?: Database['public']['Enums']['sub_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscriptions_package_id_fkey';
            columns: ['package_id'];
            isOneToOne: false;
            referencedRelation: 'subscription_packages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'subscriptions_scheduled_package_id_fkey';
            columns: ['scheduled_package_id'];
            isOneToOne: false;
            referencedRelation: 'subscription_packages';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      ledger_balances: {
        Row: {
          account: string | null;
          balance_egp: number | null;
          credit_egp: number | null;
          debit_egp: number | null;
          kind: string | null;
          merchant_id: string | null;
          merchant_name: string | null;
          name_ar: string | null;
          sort_order: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'ledger_lines_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchant_storefronts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ledger_lines_merchant_id_fkey';
            columns: ['merchant_id'];
            isOneToOne: false;
            referencedRelation: 'merchants';
            referencedColumns: ['id'];
          },
        ];
      };
      ledger_cash_movements: {
        Row: {
          account: string | null;
          amount_egp: number | null;
          code: string | null;
          entry_date: string | null;
          entry_id: string | null;
          kind: string | null;
          memo: string | null;
          reference: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      merchant_storefronts: {
        Row: {
          category_id: string | null;
          city: string | null;
          governorate: string | null;
          id: string | null;
          store_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          city?: string | null;
          governorate?: string | null;
          id?: string | null;
          store_name?: string | null;
        };
        Update: {
          category_id?: string | null;
          city?: string | null;
          governorate?: string | null;
          id?: string | null;
          store_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'merchants_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      recon_missing_movements: {
        Row: {
          account: string | null;
          amount_egp: number | null;
          code: string | null;
          entry_date: string | null;
          entry_id: string | null;
          kind: string | null;
          memo: string | null;
          reference: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      address_key: {
        Args: {
          p_area: string;
          p_building: string;
          p_governorate: string;
          p_street: string;
        };
        Returns: string;
      };
      admin_affiliate_stats: {
        Args: Record<PropertyKey, never>;
        Returns: {
          affiliate_id: string;
          balance_egp: number;
          clicks_30d: number;
          conversion_pct: number;
          earned_egp: number;
          flags: string[];
          held_orders: number;
          orders_count: number;
          pending_egp: number;
        }[];
      };
      admin_cancel_order: {
        Args: { p_order_id: string; p_reason: string };
        Returns: Json;
      };
      admin_close_month: {
        Args: { p_month: string; p_note?: string };
        Returns: Json;
      };
      admin_delete_statement: {
        Args: { p_statement: string };
        Returns: undefined;
      };
      admin_import_statement: {
        Args: {
          p_account: string;
          p_file_name: string;
          p_lines: Json;
          p_mapping: Json;
        };
        Returns: Json;
      };
      admin_log_finance_export: {
        Args: { p_period: string; p_what: string };
        Returns: undefined;
      };
      admin_name: { Args: Record<PropertyKey, never>; Returns: string };
      admin_product_costs: {
        Args: { p_ids: string[] };
        Returns: {
          cost_egp: number;
          id: string;
          seller_price_egp: number;
        }[];
      };
      admin_recon_explain_entry: {
        Args: { p_account: string; p_entry: string; p_note: string };
        Returns: undefined;
      };
      admin_recon_explain_line: {
        Args: { p_line: string; p_note: string };
        Returns: undefined;
      };
      admin_recon_line_to_expense: {
        Args: { p_category: string; p_description: string; p_line: string };
        Returns: Json;
      };
      admin_recon_match: {
        Args: { p_entry: string; p_line: string };
        Returns: undefined;
      };
      admin_recon_rematch: { Args: { p_account: string }; Returns: number };
      admin_recon_unmatch: { Args: { p_line: string }; Returns: undefined };
      admin_record_expense: {
        Args: {
          p_amount: number;
          p_category: string;
          p_description: string;
          p_paid_from: string;
          p_reference?: string;
          p_spent_on: string;
        };
        Returns: Json;
      };
      admin_reopen_month: {
        Args: { p_month: string; p_reason: string };
        Returns: Json;
      };
      admin_reverse_expense: {
        Args: { p_expense: string; p_reason: string };
        Returns: Json;
      };
      admin_review_affiliate_order: {
        Args: { p_decision: string; p_note?: string; p_order_id: string };
        Returns: Json;
      };
      admin_section_access: { Args: { p_section: string }; Returns: string };
      advance_order: {
        Args: {
          p_courier?: string;
          p_order_id: string;
          p_to: string;
          p_tracking?: string;
        };
        Returns: Json;
      };
      affiliate_balance: { Args: { p_affiliate: string }; Returns: Json };
      affiliate_checkout: {
        Args: { p_method: string; p_mode: string; p_package: string };
        Returns: {
          amount_egp: number;
          ends_at: string;
          invoice_code: string;
          package_name: string;
        }[];
      };
      affiliate_me: { Args: Record<PropertyKey, never>; Returns: Json };
      affiliate_order_risks: {
        Args: { p_affiliate: string; p_click: string; p_order: string };
        Returns: string[];
      };
      affiliate_share_pct: { Args: { p_product: string }; Returns: number };
      affiliate_shares: { Args: { p_products: string[] }; Returns: Json };
      affiliate_tier: {
        Args: { p_affiliate: string };
        Returns: Database['public']['Enums']['affiliate_tier'];
      };
      approve_return: {
        Args: { p_courier: string; p_return_id: string; p_tracking: string };
        Returns: Json;
      };
      audit_actor: {
        Args: Record<PropertyKey, never>;
        Returns: {
          actor_id: string;
          actor_kind: string;
          actor_name: string;
        }[];
      };
      audit_actor_name: { Args: Record<PropertyKey, never>; Returns: string };
      cancel_my_order: { Args: { p_order_id: string }; Returns: Json };
      cancel_my_return: { Args: { p_return_id: string }; Returns: Json };
      cancel_my_withdrawal: {
        Args: { p_withdrawal: string };
        Returns: boolean;
      };
      commission_hold_days: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      commission_value: {
        Args: {
          p_c: Omit<
            Database['public']['Tables']['affiliate_commissions']['Row'],
            Database['public']['Tables']['affiliate_commissions']['ComputedFields']
          >;
        };
        Returns: number;
      };
      compute_seller_commission_pct: {
        Args: { p_customer: number; p_seller: number };
        Returns: number;
      };
      confirm_order_payment: {
        Args: { p_amount: number; p_order_id: string; p_reference: string };
        Returns: Json;
      };
      create_affiliate_link: {
        Args: { p_channel?: string; p_product: string };
        Returns: Json;
      };
      current_affiliate_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      current_merchant_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      eg_mobile: { Args: { p: string }; Returns: string };
      expense_account: { Args: { p_category: string }; Returns: string };
      expire_unpaid_orders: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      finance_can_edit: { Args: Record<PropertyKey, never>; Returns: boolean };
      finance_can_read_pnl: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      finance_close_checklist: { Args: { p_month: string }; Returns: Json };
      finance_pnl: {
        Args: { p_from: string; p_to: string };
        Returns: {
          amount: number;
          channel: string;
          line: string;
          month: string;
        }[];
      };
      finance_pnl_detail: {
        Args: {
          p_channel?: string;
          p_from: string;
          p_lines: string[];
          p_to: string;
        };
        Returns: {
          amount: number;
          channel: string;
          entries: string;
          first_date: string;
          label: string;
          ref_code: string;
          ref_id: string;
          ref_type: string;
        }[];
      };
      finance_pnl_lines: {
        Args: { p_from: string; p_to: string };
        Returns: {
          amount: number;
          channel: string;
          entry_code: string;
          entry_date: string;
          entry_id: string;
          entry_kind: string;
          line: string;
          order_id: string;
          source_id: string;
          source_type: string;
        }[];
      };
      grant_platform_admin: {
        Args: { p_email: string; p_role: string };
        Returns: string;
      };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      launch_offer_claim: {
        Args: { p_merchant: string };
        Returns: Record<string, unknown>;
      };
      launch_offer_used: { Args: Record<PropertyKey, never>; Returns: number };
      ledger_balances_at: {
        Args: { p_date: string };
        Returns: {
          account: string;
          balance_egp: number;
          kind: string;
          name_ar: string;
          sort_order: number;
        }[];
      };
      ledger_can_read: { Args: Record<PropertyKey, never>; Returns: boolean };
      ledger_cash_account: { Args: { p_method: string }; Returns: string };
      ledger_has_payment: { Args: { p_order_id: string }; Returns: boolean };
      ledger_item_lines: {
        Args: {
          p_item: Omit<
            Database['public']['Tables']['order_items']['Row'],
            Database['public']['Tables']['order_items']['ComputedFields']
          >;
          p_qty: number;
          p_side: string;
        };
        Returns: Json;
      };
      ledger_post: {
        Args: {
          p_kind: string;
          p_lines: Json;
          p_memo: string;
          p_order_id: string;
          p_return_id: string;
        };
        Returns: string;
      };
      ledger_post_source: {
        Args: {
          p_kind: string;
          p_lines: Json;
          p_memo: string;
          p_source_id: string;
          p_source_type: string;
        };
        Returns: string;
      };
      ledger_write: {
        Args: {
          p_entry_date?: string;
          p_kind: string;
          p_lines: Json;
          p_memo: string;
          p_order_id?: string;
          p_return_id?: string;
          p_reverses_id?: string;
          p_source_id?: string;
          p_source_type?: string;
        };
        Returns: string;
      };
      link_target: { Args: { p_code: string }; Returns: Json };
      mask_payout_account: { Args: { p_account: string }; Returns: string };
      merchant_accounts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          ends_at: string;
          id: string;
          package_name: string;
          status: string;
          store_name: string;
        }[];
      };
      merchant_can_upload: { Args: { p_name: string }; Returns: boolean };
      merchant_category_fee: { Args: { p_category: string }; Returns: number };
      merchant_check_discount: {
        Args: { p_category: string; p_discount: number };
        Returns: undefined;
      };
      merchant_checkout: {
        Args: {
          p_expect_free?: boolean;
          p_merchant: string;
          p_method: string;
          p_mode: string;
          p_package: string;
          p_promo?: string;
        };
        Returns: {
          amount_egp: number;
          ends_at: string;
          invoice_code: string;
          package_name: string;
        }[];
      };
      merchant_dashboard: { Args: { p_merchant: string }; Returns: Json };
      merchant_doc_path_ok: {
        Args: { p_path: string; p_uid: string };
        Returns: boolean;
      };
      merchant_docs_admin: { Args: { p_level: string }; Returns: boolean };
      merchant_docs_missing: { Args: { p_merchant: string }; Returns: number };
      merchant_docs_overdue: { Args: { p_merchant: string }; Returns: boolean };
      merchant_hidden_reason: { Args: { p_merchant: string }; Returns: string };
      merchant_is_active: { Args: { p_merchant: string }; Returns: boolean };
      merchant_launch_offer: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      merchant_my_documents: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      merchant_payout_summary: { Args: { p_merchant: string }; Returns: Json };
      merchant_photo_ok: {
        Args: { p_merchant: string; p_url: string };
        Returns: boolean;
      };
      merchant_promo: {
        Args: { p_code: string };
        Returns: {
          code: string;
          label_ar: string;
          ok: boolean;
          pct: number;
          reason: string;
        }[];
      };
      merchant_review_status: {
        Args: { p_merchant: string };
        Returns: {
          category_id: string;
          category_name: string;
          live_count: number;
          merchant_rejection: string;
          merchant_status: string;
          name_ar: string;
          price_egp: number;
          product_id: string;
          product_status: string;
          rejection_reason: string;
          reviewed_at: string;
          submission_code: string;
          submitted_at: string;
        }[];
      };
      merchant_set_item_status: {
        Args: { p_item: string; p_merchant: string; p_status: string };
        Returns: undefined;
      };
      merchant_storefront_visible: {
        Args: { p_merchant: string };
        Returns: boolean;
      };
      merchant_submit_product: {
        Args: {
          p_category?: string;
          p_description: string;
          p_discount_pct: number;
          p_height_cm: number;
          p_length_cm: number;
          p_merchant: string;
          p_name: string;
          p_old_price: number;
          p_photos: string[];
          p_price: number;
          p_product?: string;
          p_shipping_type: string;
          p_stock: number;
          p_weight_kg: number;
          p_width_cm: number;
        };
        Returns: {
          id: string;
          status: string;
          submission_code: string;
          submitted_at: string;
        }[];
      };
      merchant_subscribe: {
        Args: {
          p_expect_free?: boolean;
          p_merchant: string;
          p_method: string;
          p_package: string;
          p_promo: string;
        };
        Returns: {
          amount_egp: number;
          ends_at: string;
          free_trial: boolean;
          invoice_code: string;
          package_name: string;
          product_limit: number;
          starts_at: string;
          subscription_code: string;
        }[];
      };
      merchant_subscription_action: {
        Args: { p_action: string; p_merchant: string; p_package?: string };
        Returns: undefined;
      };
      merchant_unsettled: {
        Args: { p_merchant: string };
        Returns: {
          amount: number;
          entry_id: string;
          kind: string;
          order_id: string;
          ready: boolean;
        }[];
      };
      merchant_update_product: {
        Args: {
          p_discount_pct?: number;
          p_merchant: string;
          p_paused?: boolean;
          p_price?: number;
          p_product: string;
          p_stock?: number;
        };
        Returns: undefined;
      };
      merchant_upload_document: {
        Args: { p_file_name: string; p_kind: string; p_path: string };
        Returns: string;
      };
      money_reference: { Args: { p_reference: string }; Returns: string };
      month_is_closed: { Args: { p_date: string }; Returns: boolean };
      my_affiliate_balance: { Args: Record<PropertyKey, never>; Returns: Json };
      my_affiliate_commissions: {
        Args: { p_before?: string; p_limit?: number };
        Returns: Json;
      };
      my_affiliate_daily: { Args: { p_days?: number }; Returns: Json };
      my_affiliate_links: { Args: Record<PropertyKey, never>; Returns: Json };
      my_affiliate_membership: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      my_affiliate_withdrawals: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      normalize_payout_account: {
        Args: { p_account: string; p_method: string };
        Returns: string;
      };
      order_item_returned_qty: {
        Args: { p_except?: string; p_order_item_id: string };
        Returns: number;
      };
      order_note_event: {
        Args: { p_note: string; p_order_id: string };
        Returns: undefined;
      };
      order_require_edit: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      order_restock: { Args: { p_order_id: string }; Returns: undefined };
      order_set_items: {
        Args: {
          p_order_id: string;
          p_status: Database['public']['Enums']['order_status'];
        };
        Returns: undefined;
      };
      pay_affiliate_withdrawal: {
        Args: { p_reference: string; p_withdrawal: string };
        Returns: Json;
      };
      pay_merchant_settlement: {
        Args: { p_reference: string; p_settlement: string };
        Returns: Json;
      };
      payment_options: { Args: Record<PropertyKey, never>; Returns: Json };
      place_order: {
        Args: {
          p_address_id: string;
          p_clicks?: Json;
          p_expected_total: number;
          p_items: Json;
          p_notes?: string;
          p_payment_method: string;
          p_request_id: string;
        };
        Returns: Json;
      };
      prepare_merchant_settlements: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      product_cover: { Args: { p_product: string }; Returns: string };
      product_offer: {
        Args: { p_clicks?: Json; p_product: string };
        Returns: Json;
      };
      product_promotable: { Args: { p_product: string }; Returns: boolean };
      quote_cart: {
        Args: { p_clicks?: Json; p_governorate: string; p_items: Json };
        Returns: Json;
      };
      quote_my_return: {
        Args: { p_items: Json; p_order_id: string; p_reason: string };
        Returns: Json;
      };
      receive_return: {
        Args: { p_restock: boolean; p_return_id: string };
        Returns: Json;
      };
      recon_auto_match: { Args: { p_account: string }; Returns: number };
      recon_days: {
        Args: { p_account: string; p_from?: string; p_to?: string };
        Returns: {
          day: string;
          explained: number;
          lines: number;
          matched: number;
          open_entries: number;
          open_lines: number;
          statement_in: number;
          statement_out: number;
        }[];
      };
      recon_norm: { Args: { p: string }; Returns: string };
      recon_open_count: {
        Args: { p_from?: string; p_to?: string };
        Returns: number;
      };
      record_link_click: {
        Args: { p_code: string; p_visitor: string };
        Returns: Json;
      };
      refresh_affiliate_tiers: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      refund_cancelled_order: {
        Args: { p_amount: number; p_order_id: string; p_reference: string };
        Returns: Json;
      };
      refund_reference_taken: { Args: { p_ref: string }; Returns: boolean };
      refund_require_access: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      refund_return: {
        Args: { p_amount: number; p_reference: string; p_return_id: string };
        Returns: Json;
      };
      register_affiliate: {
        Args: {
          p_governorate: string;
          p_name: string;
          p_payout_account: string;
          p_payout_method: string;
          p_phone: string;
        };
        Returns: {
          code: string;
          status: Database['public']['Enums']['affiliate_status'];
        }[];
      };
      register_merchant: {
        Args: {
          p_address: string;
          p_area: string;
          p_category: string;
          p_contact_name: string;
          p_cr_number: string;
          p_documents: Json;
          p_email: string;
          p_governorate: string;
          p_kind: string;
          p_national_id: string;
          p_package: string;
          p_payout_account: string;
          p_payout_method: string;
          p_phone: string;
          p_store_name: string;
          p_tax_id: string;
        };
        Returns: {
          id: string;
          marketplace_fee_pct: number;
          status: Database['public']['Enums']['merchant_status'];
        }[];
      };
      reject_affiliate_withdrawal: {
        Args: { p_reason: string; p_withdrawal: string };
        Returns: boolean;
      };
      reject_order_payment: {
        Args: { p_order_id: string; p_reason: string };
        Returns: Json;
      };
      reject_return: {
        Args: { p_reason: string; p_return_id: string };
        Returns: Json;
      };
      release_affiliate_commissions: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      request_affiliate_withdrawal: {
        Args: { p_amount: number };
        Returns: Json;
      };
      request_return: {
        Args: {
          p_details: string;
          p_items: Json;
          p_order_id: string;
          p_reason: string;
          p_refund_method: string;
          p_refund_to: string;
        };
        Returns: Json;
      };
      require_affiliate_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      require_merchant_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      resolve_link_attribution: {
        Args: { p_buyer: string; p_clicks: Json; p_items: Json };
        Returns: {
          affiliate_id: string;
          click_id: string;
          clicked_at: string;
          link_id: string;
          product_id: string;
        }[];
      };
      return_amounts: {
        Args: {
          p_items: Json;
          p_order: Omit<
            Database['public']['Tables']['orders']['Row'],
            Database['public']['Tables']['orders']['ComputedFields']
          >;
          p_reason: string;
        };
        Returns: Json;
      };
      return_policy: { Args: Record<PropertyKey, never>; Returns: Json };
      review_merchant_document: {
        Args: { p_approve: boolean; p_document: string; p_reason?: string };
        Returns: string;
      };
      set_affiliate_link_active: {
        Args: { p_active: boolean; p_link: string };
        Returns: boolean;
      };
      submit_payment_reference: {
        Args: { p_order_id: string; p_reference: string };
        Returns: Json;
      };
      update_my_affiliate_profile: {
        Args: { p_governorate: string; p_name: string };
        Returns: Json;
      };
      update_my_payout: {
        Args: { p_account: string; p_method: string };
        Returns: Json;
      };
    };
    Enums: {
      affiliate_status: 'pending' | 'active' | 'suspended' | 'rejected';
      affiliate_tier: 'starter' | 'pro' | 'elite';
      merchant_status: 'pending' | 'active' | 'suspended' | 'rejected';
      order_status:
        | 'new'
        | 'confirmed'
        | 'processing'
        | 'shipped'
        | 'delivered'
        | 'cancelled'
        | 'returned'
        | 'refunded';
      party_type: 'merchant' | 'affiliate';
      payment_kind: 'new' | 'renewal' | 'upgrade';
      payment_method: 'cod' | 'card' | 'wallet' | 'instapay';
      product_owner_type: 'bayya3een' | 'merchant';
      product_status: 'draft' | 'under_review' | 'live' | 'rejected' | 'hidden';
      promo_applies: 'all' | 'merchant' | 'affiliate';
      sub_payment_status: 'paid' | 'refunded';
      sub_status: 'active' | 'cancelled' | 'expired';
      withdrawal_method: 'vf' | 'ip' | 'bank';
      withdrawal_status: 'pending' | 'withdrawn' | 'cancelled';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  storage: {
    Tables: {
      bucket_lifecycle_states: {
        Row: {
          bucket_id: string;
          claim_id: string | null;
          claim_until: string | null;
          continuation: Json | null;
          failure_count: number;
          generation: string | null;
          last_completed_at: string | null;
          last_error: Json | null;
          last_result: Json | null;
          last_started_at: string | null;
          last_success_at: string | null;
          next_run_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          claim_id?: string | null;
          claim_until?: string | null;
          continuation?: Json | null;
          failure_count?: number;
          generation?: string | null;
          last_completed_at?: string | null;
          last_error?: Json | null;
          last_result?: Json | null;
          last_started_at?: string | null;
          last_success_at?: string | null;
          next_run_at?: string | null;
          updated_at?: string;
        };
        Update: {
          bucket_id?: string;
          claim_id?: string | null;
          claim_until?: string | null;
          continuation?: Json | null;
          failure_count?: number;
          generation?: string | null;
          last_completed_at?: string | null;
          last_error?: Json | null;
          last_result?: Json | null;
          last_started_at?: string | null;
          last_success_at?: string | null;
          next_run_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bucket_lifecycle_states_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: true;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
        ];
      };
      buckets: {
        Row: {
          allowed_mime_types: string[] | null;
          avif_autodetection: boolean | null;
          created_at: string | null;
          file_size_limit: number | null;
          id: string;
          lifecycle_configuration: Json | null;
          lifecycle_configuration_generation: string | null;
          name: string;
          owner: string | null;
          owner_id: string | null;
          public: boolean | null;
          type: Database['storage']['Enums']['buckettype'];
          updated_at: string | null;
          versioning_status: string;
        };
        ComputedFields: never;
        Insert: {
          allowed_mime_types?: string[] | null;
          avif_autodetection?: boolean | null;
          created_at?: string | null;
          file_size_limit?: number | null;
          id: string;
          lifecycle_configuration?: Json | null;
          lifecycle_configuration_generation?: string | null;
          name: string;
          owner?: string | null;
          owner_id?: string | null;
          public?: boolean | null;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string | null;
          versioning_status?: string;
        };
        Update: {
          allowed_mime_types?: string[] | null;
          avif_autodetection?: boolean | null;
          created_at?: string | null;
          file_size_limit?: number | null;
          id?: string;
          lifecycle_configuration?: Json | null;
          lifecycle_configuration_generation?: string | null;
          name?: string;
          owner?: string | null;
          owner_id?: string | null;
          public?: boolean | null;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string | null;
          versioning_status?: string;
        };
        Relationships: [];
      };
      buckets_analytics: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          format: string;
          id: string;
          name: string;
          type: Database['storage']['Enums']['buckettype'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          format?: string;
          id?: string;
          name: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          format?: string;
          id?: string;
          name?: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Relationships: [];
      };
      buckets_vectors: {
        Row: {
          created_at: string;
          id: string;
          type: Database['storage']['Enums']['buckettype'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Relationships: [];
      };
      iceberg_namespaces: {
        Row: {
          bucket_name: string;
          catalog_id: string;
          created_at: string;
          id: string;
          metadata: NonNullable<Json>;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_name: string;
          catalog_id: string;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          name: string;
          updated_at?: string;
        };
        Update: {
          bucket_name?: string;
          catalog_id?: string;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'iceberg_namespaces_catalog_id_fkey';
            columns: ['catalog_id'];
            isOneToOne: false;
            referencedRelation: 'buckets_analytics';
            referencedColumns: ['id'];
          },
        ];
      };
      iceberg_tables: {
        Row: {
          bucket_name: string;
          catalog_id: string;
          created_at: string;
          id: string;
          location: string;
          name: string;
          namespace_id: string;
          remote_table_id: string | null;
          shard_id: string | null;
          shard_key: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_name: string;
          catalog_id: string;
          created_at?: string;
          id?: string;
          location: string;
          name: string;
          namespace_id: string;
          remote_table_id?: string | null;
          shard_id?: string | null;
          shard_key?: string | null;
          updated_at?: string;
        };
        Update: {
          bucket_name?: string;
          catalog_id?: string;
          created_at?: string;
          id?: string;
          location?: string;
          name?: string;
          namespace_id?: string;
          remote_table_id?: string | null;
          shard_id?: string | null;
          shard_key?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'iceberg_tables_catalog_id_fkey';
            columns: ['catalog_id'];
            isOneToOne: false;
            referencedRelation: 'buckets_analytics';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'iceberg_tables_namespace_id_fkey';
            columns: ['namespace_id'];
            isOneToOne: false;
            referencedRelation: 'iceberg_namespaces';
            referencedColumns: ['id'];
          },
        ];
      };
      lifecycle_abandoned_artifacts: {
        Row: {
          attempted_at: string;
          bucket_id: string;
          key: string;
          name: string;
          version: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempted_at?: string;
          bucket_id: string;
          key: string;
          name: string;
          version?: string | null;
        };
        Update: {
          attempted_at?: string;
          bucket_id?: string;
          key?: string;
          name?: string;
          version?: string | null;
        };
        Relationships: [];
      };
      migrations: {
        Row: {
          executed_at: string | null;
          hash: string;
          id: number;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          executed_at?: string | null;
          hash: string;
          id: number;
          name: string;
        };
        Update: {
          executed_at?: string | null;
          hash?: string;
          id?: number;
          name?: string;
        };
        Relationships: [];
      };
      objects: {
        Row: {
          archived_at: string | null;
          bucket_id: string | null;
          created_at: string | null;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          last_accessed_at: string | null;
          metadata: Json | null;
          name: string | null;
          owner: string | null;
          owner_id: string | null;
          path_tokens: string[] | null;
          updated_at: string | null;
          user_metadata: Json | null;
          version: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          bucket_id?: string | null;
          created_at?: string | null;
          id?: string;
          is_delete_marker?: boolean;
          is_versioned?: boolean;
          last_accessed_at?: string | null;
          metadata?: Json | null;
          name?: string | null;
          owner?: string | null;
          owner_id?: string | null;
          path_tokens?: never;
          updated_at?: string | null;
          user_metadata?: Json | null;
          version?: string | null;
        };
        Update: {
          archived_at?: string | null;
          bucket_id?: string | null;
          created_at?: string | null;
          id?: string;
          is_delete_marker?: boolean;
          is_versioned?: boolean;
          last_accessed_at?: string | null;
          metadata?: Json | null;
          name?: string | null;
          owner?: string | null;
          owner_id?: string | null;
          path_tokens?: never;
          updated_at?: string | null;
          user_metadata?: Json | null;
          version?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'objects_bucketId_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
        ];
      };
      s3_multipart_uploads: {
        Row: {
          bucket_id: string;
          created_at: string;
          id: string;
          in_progress_size: number;
          key: string;
          metadata: Json | null;
          owner_id: string | null;
          upload_signature: string;
          user_metadata: Json | null;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          created_at?: string;
          id: string;
          in_progress_size?: number;
          key: string;
          metadata?: Json | null;
          owner_id?: string | null;
          upload_signature: string;
          user_metadata?: Json | null;
          version: string;
        };
        Update: {
          bucket_id?: string;
          created_at?: string;
          id?: string;
          in_progress_size?: number;
          key?: string;
          metadata?: Json | null;
          owner_id?: string | null;
          upload_signature?: string;
          user_metadata?: Json | null;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: 's3_multipart_uploads_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
        ];
      };
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string;
          created_at: string;
          etag: string;
          id: string;
          key: string;
          owner_id: string | null;
          part_number: number;
          size: number;
          upload_id: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          created_at?: string;
          etag: string;
          id?: string;
          key: string;
          owner_id?: string | null;
          part_number: number;
          size?: number;
          upload_id: string;
          version: string;
        };
        Update: {
          bucket_id?: string;
          created_at?: string;
          etag?: string;
          id?: string;
          key?: string;
          owner_id?: string | null;
          part_number?: number;
          size?: number;
          upload_id?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: 's3_multipart_uploads_parts_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 's3_multipart_uploads_parts_upload_id_fkey';
            columns: ['upload_id'];
            isOneToOne: false;
            referencedRelation: 's3_multipart_uploads';
            referencedColumns: ['id'];
          },
        ];
      };
      vector_indexes: {
        Row: {
          bucket_id: string;
          created_at: string;
          data_type: string;
          dimension: number;
          distance_metric: string;
          id: string;
          metadata_configuration: Json | null;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          created_at?: string;
          data_type: string;
          dimension: number;
          distance_metric: string;
          id?: string;
          metadata_configuration?: Json | null;
          name: string;
          updated_at?: string;
        };
        Update: {
          bucket_id?: string;
          created_at?: string;
          data_type?: string;
          dimension?: number;
          distance_metric?: string;
          id?: string;
          metadata_configuration?: Json | null;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'vector_indexes_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets_vectors';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      allow_any_operation: {
        Args: { expected_operations: string[] };
        Returns: boolean;
      };
      allow_only_operation: {
        Args: { expected_operation: string };
        Returns: boolean;
      };
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string };
        Returns: undefined;
      };
      delete_lifecycle_objects: {
        Args: { object_ids: string[] };
        Returns: {
          id: string;
          is_delete_marker: boolean;
          metadata: Json;
        }[];
      };
      extension: { Args: { name: string }; Returns: string };
      filename: { Args: { name: string }; Returns: string };
      foldername: { Args: { name: string }; Returns: string[] };
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string };
        Returns: string;
      };
      get_size_by_bucket: {
        Args: { delete_markers?: string; noncurrent_versions?: string };
        Returns: {
          bucket_id: string;
          size: number;
        }[];
      };
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string;
          delimiter_param: string;
          max_keys?: number;
          next_key_token?: string;
          next_upload_token?: string;
          prefix_param: string;
          raw_prefix_param?: string;
        };
        Returns: {
          created_at: string;
          id: string;
          key: string;
        }[];
      };
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string;
          delete_markers?: string;
          delimiter_param: string;
          max_keys?: number;
          next_token?: string;
          next_token_archived_at?: string;
          next_token_version?: string;
          noncurrent_versions?: string;
          prefix_param: string;
          sort_order?: string;
          start_after?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
      operation: { Args: Record<PropertyKey, never>; Returns: string };
      reconcile_lifecycle_state: {
        Args: { policy_changed: boolean; target_bucket_id: string };
        Returns: undefined;
      };
      search: {
        Args: {
          bucketname: string;
          delete_markers?: string;
          levels?: number;
          limits?: number;
          noncurrent_versions?: string;
          offsets?: number;
          prefix: string;
          search?: string;
          sortcolumn?: string;
          sortorder?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
      search_by_timestamp: {
        Args: {
          delete_markers?: string;
          noncurrent_versions?: string;
          p_bucket_id: string;
          p_level: number;
          p_limit: number;
          p_prefix: string;
          p_sort_column: string;
          p_sort_column_after: string;
          p_sort_order: string;
          p_start_after: string;
          p_start_after_version?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          key: string;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
      search_v2: {
        Args: {
          bucket_name: string;
          delete_markers?: string;
          levels?: number;
          limits?: number;
          noncurrent_versions?: string;
          prefix: string;
          sort_column?: string;
          sort_column_after?: string;
          sort_order?: string;
          start_after?: string;
          start_after_archived_at?: string;
          start_after_is_continuation?: boolean;
          start_after_version?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          key: string;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
    };
    Enums: {
      buckettype: 'STANDARD' | 'ANALYTICS' | 'VECTOR';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  'public'
>];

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
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema['Enums']
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      affiliate_status: ['pending', 'active', 'suspended', 'rejected'],
      affiliate_tier: ['starter', 'pro', 'elite'],
      merchant_status: ['pending', 'active', 'suspended', 'rejected'],
      order_status: [
        'new',
        'confirmed',
        'processing',
        'shipped',
        'delivered',
        'cancelled',
        'returned',
        'refunded',
      ],
      party_type: ['merchant', 'affiliate'],
      payment_kind: ['new', 'renewal', 'upgrade'],
      payment_method: ['cod', 'card', 'wallet', 'instapay'],
      product_owner_type: ['bayya3een', 'merchant'],
      product_status: ['draft', 'under_review', 'live', 'rejected', 'hidden'],
      promo_applies: ['all', 'merchant', 'affiliate'],
      sub_payment_status: ['paid', 'refunded'],
      sub_status: ['active', 'cancelled', 'expired'],
      withdrawal_method: ['vf', 'ip', 'bank'],
      withdrawal_status: ['pending', 'withdrawn', 'cancelled'],
    },
  },
  storage: {
    Enums: {
      buckettype: ['STANDARD', 'ANALYTICS', 'VECTOR'],
    },
  },
} as const;
