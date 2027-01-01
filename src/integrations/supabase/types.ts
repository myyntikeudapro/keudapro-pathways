export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_talent_members: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          id: string
          role: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
          role?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          role?: string
          user_id?: string | null
        }
        Relationships: []
      }
      ai_talent_projects: {
        Row: {
          commitment_accepted: boolean
          created_at: string
          created_by: string | null
          data_scope: string | null
          deliverable: string | null
          id: string
          metric: string | null
          owner_name: string | null
          owner_org: string
          participant_user_id: string | null
          path: number
          problem: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commitment_accepted?: boolean
          created_at?: string
          created_by?: string | null
          data_scope?: string | null
          deliverable?: string | null
          id?: string
          metric?: string | null
          owner_name?: string | null
          owner_org?: string
          participant_user_id?: string | null
          path: number
          problem?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          commitment_accepted?: boolean
          created_at?: string
          created_by?: string | null
          data_scope?: string | null
          deliverable?: string | null
          id?: string
          metric?: string | null
          owner_name?: string | null
          owner_org?: string
          participant_user_id?: string | null
          path?: number
          problem?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      booking_requests: {
        Row: {
          ai_classified_at: string | null
          ai_level: string | null
          ai_model: string | null
          ai_procurement: string | null
          ai_recommendation: string | null
          company_programme_id: string | null
          contact_id: string | null
          created_at: string
          deal_value: number | null
          email: string
          handled_by: string | null
          id: string
          lost_reason: string | null
          meeting_format: string
          message: string
          mt_delegates: string[]
          mt_personal: boolean
          mt_production_owner: string | null
          name: string
          notes: string | null
          organization: string | null
          organization_id: string | null
          owner_id: string | null
          phone: string | null
          project_number: number | null
          sale_closed_at: string | null
          service_key: string | null
          session_id: string | null
          severa_number: string | null
          source: string | null
          status: string
          training_model: string | null
          updated_at: string | null
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        ComputedFields: never
        Insert: {
          ai_classified_at?: string | null
          ai_level?: string | null
          ai_model?: string | null
          ai_procurement?: string | null
          ai_recommendation?: string | null
          company_programme_id?: string | null
          contact_id?: string | null
          created_at?: string
          deal_value?: number | null
          email: string
          handled_by?: string | null
          id?: string
          lost_reason?: string | null
          meeting_format: string
          message: string
          mt_delegates?: string[]
          mt_personal?: boolean
          mt_production_owner?: string | null
          name: string
          notes?: string | null
          organization?: string | null
          organization_id?: string | null
          owner_id?: string | null
          phone?: string | null
          project_number?: number | null
          sale_closed_at?: string | null
          service_key?: string | null
          session_id?: string | null
          severa_number?: string | null
          source?: string | null
          status?: string
          training_model?: string | null
          updated_at?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          ai_classified_at?: string | null
          ai_level?: string | null
          ai_model?: string | null
          ai_procurement?: string | null
          ai_recommendation?: string | null
          company_programme_id?: string | null
          contact_id?: string | null
          created_at?: string
          deal_value?: number | null
          email?: string
          handled_by?: string | null
          id?: string
          lost_reason?: string | null
          meeting_format?: string
          message?: string
          mt_delegates?: string[]
          mt_personal?: boolean
          mt_production_owner?: string | null
          name?: string
          notes?: string | null
          organization?: string | null
          organization_id?: string | null
          owner_id?: string | null
          phone?: string | null
          project_number?: number | null
          sale_closed_at?: string | null
          service_key?: string | null
          session_id?: string | null
          severa_number?: string | null
          source?: string | null
          status?: string
          training_model?: string | null
          updated_at?: string | null
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_requests_company_programme_id_fkey"
            columns: ["company_programme_id"]
            isOneToOne: false
            referencedRelation: "prod_programme_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_requests_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      card_categories: {
        Row: {
          category_slug: string
          created_at: string
          id: string
          label: string
          page_slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_slug: string
          created_at?: string
          id?: string
          label: string
          page_slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          category_slug?: string
          created_at?: string
          id?: string
          label?: string
          page_slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      cat_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      cat_focus_areas: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
          year?: number | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
          year?: number | null
        }
        Relationships: []
      }
      cat_offerings: {
        Row: {
          administrative_ends_at: string | null
          capacity: number
          created_at: string
          delivery_id: string | null
          ends_at: string
          free_cancel_days: number
          go_decided_at: string | null
          go_decided_by: string | null
          go_reason: string | null
          go_status: string
          group_key: string | null
          id: string
          late_cancel_pct: number
          location: string | null
          min_participants: number | null
          price_version_id: string
          product_id: string
          reg_closes_at: string
          reg_opens_at: string
          registration_enabled: boolean
          schedule: NonNullable<Json>
          source_deadline: string | null
          source_key: string | null
          source_status: string | null
          starts_at: string
          status: string
          waitlist_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          administrative_ends_at?: string | null
          capacity: number
          created_at?: string
          delivery_id?: string | null
          ends_at: string
          free_cancel_days?: number
          go_decided_at?: string | null
          go_decided_by?: string | null
          go_reason?: string | null
          go_status?: string
          group_key?: string | null
          id?: string
          late_cancel_pct?: number
          location?: string | null
          min_participants?: number | null
          price_version_id: string
          product_id: string
          reg_closes_at: string
          reg_opens_at: string
          registration_enabled?: boolean
          schedule?: NonNullable<Json>
          source_deadline?: string | null
          source_key?: string | null
          source_status?: string | null
          starts_at: string
          status?: string
          waitlist_enabled?: boolean
        }
        Update: {
          administrative_ends_at?: string | null
          capacity?: number
          created_at?: string
          delivery_id?: string | null
          ends_at?: string
          free_cancel_days?: number
          go_decided_at?: string | null
          go_decided_by?: string | null
          go_reason?: string | null
          go_status?: string
          group_key?: string | null
          id?: string
          late_cancel_pct?: number
          location?: string | null
          min_participants?: number | null
          price_version_id?: string
          product_id?: string
          reg_closes_at?: string
          reg_opens_at?: string
          registration_enabled?: boolean
          schedule?: NonNullable<Json>
          source_deadline?: string | null
          source_key?: string | null
          source_status?: string | null
          starts_at?: string
          status?: string
          waitlist_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "cat_offerings_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_offerings_price_version_id_fkey"
            columns: ["price_version_id"]
            isOneToOne: false
            referencedRelation: "cat_price_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_offerings_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "cat_products"
            referencedColumns: ["id"]
          },
        ]
      }
      cat_parties: {
        Row: {
          billing_address: string | null
          billing_city: string | null
          billing_postal_code: string | null
          business_id: string | null
          contact_name: string
          created_at: string
          einvoice_address: string | null
          einvoice_operator: string | null
          email: string
          id: string
          kind: string
          order_reference: string | null
          org_name: string | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          billing_address?: string | null
          billing_city?: string | null
          billing_postal_code?: string | null
          business_id?: string | null
          contact_name: string
          created_at?: string
          einvoice_address?: string | null
          einvoice_operator?: string | null
          email: string
          id?: string
          kind: string
          order_reference?: string | null
          org_name?: string | null
          phone?: string | null
        }
        Update: {
          billing_address?: string | null
          billing_city?: string | null
          billing_postal_code?: string | null
          business_id?: string | null
          contact_name?: string
          created_at?: string
          einvoice_address?: string | null
          einvoice_operator?: string | null
          email?: string
          id?: string
          kind?: string
          order_reference?: string | null
          org_name?: string | null
          phone?: string | null
        }
        Relationships: []
      }
      cat_price_versions: {
        Row: {
          created_at: string
          id: string
          locked_at: string | null
          product_id: string
          unit_price: number
          valid_from: string
          valid_to: string | null
          vat_basis: string
          version_no: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          locked_at?: string | null
          product_id: string
          unit_price: number
          valid_from: string
          valid_to?: string | null
          vat_basis: string
          version_no: number
        }
        Update: {
          created_at?: string
          id?: string
          locked_at?: string | null
          product_id?: string
          unit_price?: number
          valid_from?: string
          valid_to?: string | null
          vat_basis?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "cat_price_versions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "cat_products"
            referencedColumns: ["id"]
          },
        ]
      }
      cat_products: {
        Row: {
          approved_code: string | null
          archived_at: string | null
          archived_by: string | null
          category_id: string | null
          copied_from_id: string | null
          created_at: string
          delivery_mode: string | null
          delivery_type: string | null
          description: string
          duration_text: string | null
          focus_area_id: string | null
          id: string
          invoicer: string | null
          listing_kind: string
          name: string
          netvisor_product_code: string | null
          price_text: string | null
          pricing_estimate: Json | null
          product_code: string | null
          production_model: string | null
          production_owner_id: string
          public_path: string | null
          published_at: string | null
          published_by: string | null
          review_interval_months: number
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sales_owner_id: string
          service_key: string
          slug: string
          status: string
          target_group: string | null
          template_key: string | null
          training_card_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_code?: string | null
          archived_at?: string | null
          archived_by?: string | null
          category_id?: string | null
          copied_from_id?: string | null
          created_at?: string
          delivery_mode?: string | null
          delivery_type?: string | null
          description?: string
          duration_text?: string | null
          focus_area_id?: string | null
          id?: string
          invoicer?: string | null
          listing_kind?: string
          name: string
          netvisor_product_code?: string | null
          price_text?: string | null
          pricing_estimate?: Json | null
          product_code?: string | null
          production_model?: string | null
          production_owner_id: string
          public_path?: string | null
          published_at?: string | null
          published_by?: string | null
          review_interval_months?: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sales_owner_id: string
          service_key: string
          slug: string
          status?: string
          target_group?: string | null
          template_key?: string | null
          training_card_id?: string | null
          updated_at?: string
        }
        Update: {
          approved_code?: string | null
          archived_at?: string | null
          archived_by?: string | null
          category_id?: string | null
          copied_from_id?: string | null
          created_at?: string
          delivery_mode?: string | null
          delivery_type?: string | null
          description?: string
          duration_text?: string | null
          focus_area_id?: string | null
          id?: string
          invoicer?: string | null
          listing_kind?: string
          name?: string
          netvisor_product_code?: string | null
          price_text?: string | null
          pricing_estimate?: Json | null
          product_code?: string | null
          production_model?: string | null
          production_owner_id?: string
          public_path?: string | null
          published_at?: string | null
          published_by?: string | null
          review_interval_months?: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sales_owner_id?: string
          service_key?: string
          slug?: string
          status?: string
          target_group?: string | null
          template_key?: string | null
          training_card_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cat_products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "cat_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_products_copied_from_id_fkey"
            columns: ["copied_from_id"]
            isOneToOne: false
            referencedRelation: "cat_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_products_focus_area_id_fkey"
            columns: ["focus_area_id"]
            isOneToOne: false
            referencedRelation: "cat_focus_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_products_template_key_fkey"
            columns: ["template_key"]
            isOneToOne: false
            referencedRelation: "prod_templates"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "cat_products_training_card_id_fkey"
            columns: ["training_card_id"]
            isOneToOne: false
            referencedRelation: "training_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      cat_registration_answers: {
        Row: {
          billing_details_pending: boolean
          cancellation_accepted_at: string
          cancellation_url: string | null
          city: string
          created_at: string
          extra_info: string | null
          form_version: string
          id: string
          offering_id: string
          orientation: string | null
          payer_option: string
          payer_option_label: string
          phone_country: string
          phone_number: string
          postal_code: string
          price_accepted_at: string
          price_amount: number
          price_version_id: string
          privacy_accepted_at: string
          privacy_url: string | null
          program: string
          registration_id: string
          seat_id: string
          street_address: string
          terms_accepted_at: string | null
          terms_review_status: string | null
          terms_version: string | null
          vat_basis: string
        }
        ComputedFields: never
        Insert: {
          billing_details_pending?: boolean
          cancellation_accepted_at: string
          cancellation_url?: string | null
          city: string
          created_at?: string
          extra_info?: string | null
          form_version: string
          id?: string
          offering_id: string
          orientation?: string | null
          payer_option: string
          payer_option_label: string
          phone_country: string
          phone_number: string
          postal_code: string
          price_accepted_at: string
          price_amount: number
          price_version_id: string
          privacy_accepted_at: string
          privacy_url?: string | null
          program: string
          registration_id: string
          seat_id: string
          street_address: string
          terms_accepted_at?: string | null
          terms_review_status?: string | null
          terms_version?: string | null
          vat_basis: string
        }
        Update: {
          billing_details_pending?: boolean
          cancellation_accepted_at?: string
          cancellation_url?: string | null
          city?: string
          created_at?: string
          extra_info?: string | null
          form_version?: string
          id?: string
          offering_id?: string
          orientation?: string | null
          payer_option?: string
          payer_option_label?: string
          phone_country?: string
          phone_number?: string
          postal_code?: string
          price_accepted_at?: string
          price_amount?: number
          price_version_id?: string
          privacy_accepted_at?: string
          privacy_url?: string | null
          program?: string
          registration_id?: string
          seat_id?: string
          street_address?: string
          terms_accepted_at?: string | null
          terms_review_status?: string | null
          terms_version?: string | null
          vat_basis?: string
        }
        Relationships: [
          {
            foreignKeyName: "cat_registration_answers_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "cat_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_registration_answers_price_version_id_fkey"
            columns: ["price_version_id"]
            isOneToOne: false
            referencedRelation: "cat_price_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_registration_answers_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: true
            referencedRelation: "cat_registrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_registration_answers_seat_id_fkey"
            columns: ["seat_id"]
            isOneToOne: true
            referencedRelation: "cat_seats"
            referencedColumns: ["id"]
          },
        ]
      }
      cat_registrations: {
        Row: {
          billing_party_id: string
          buyer_party_id: string
          created_at: string
          id: string
          marketing_consent: boolean
          offering_id: string
          order_id: string | null
          payer_party_id: string
          privacy_version: string
          seats_requested: number
          source: string
          status: string
          terms_accepted_at: string
        }
        ComputedFields: never
        Insert: {
          billing_party_id: string
          buyer_party_id: string
          created_at?: string
          id?: string
          marketing_consent?: boolean
          offering_id: string
          order_id?: string | null
          payer_party_id: string
          privacy_version: string
          seats_requested: number
          source: string
          status?: string
          terms_accepted_at: string
        }
        Update: {
          billing_party_id?: string
          buyer_party_id?: string
          created_at?: string
          id?: string
          marketing_consent?: boolean
          offering_id?: string
          order_id?: string | null
          payer_party_id?: string
          privacy_version?: string
          seats_requested?: number
          source?: string
          status?: string
          terms_accepted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cat_registrations_billing_party_id_fkey"
            columns: ["billing_party_id"]
            isOneToOne: false
            referencedRelation: "cat_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_registrations_buyer_party_id_fkey"
            columns: ["buyer_party_id"]
            isOneToOne: false
            referencedRelation: "cat_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_registrations_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "cat_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_registrations_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_registrations_payer_party_id_fkey"
            columns: ["payer_party_id"]
            isOneToOne: false
            referencedRelation: "cat_parties"
            referencedColumns: ["id"]
          },
        ]
      }
      cat_seats: {
        Row: {
          created_at: string
          hold_expires_at: string | null
          id: string
          offering_id: string
          participant_email: string | null
          participant_name: string | null
          registration_id: string
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hold_expires_at?: string | null
          id?: string
          offering_id: string
          participant_email?: string | null
          participant_name?: string | null
          registration_id: string
          state: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          hold_expires_at?: string | null
          id?: string
          offering_id?: string
          participant_email?: string | null
          participant_name?: string | null
          registration_id?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cat_seats_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "cat_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_seats_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "cat_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      cat_waitlist: {
        Row: {
          created_at: string
          id: string
          offering_id: string
          position: number
          registration_id: string
          seats: number
          state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          offering_id: string
          position: number
          registration_id: string
          seats: number
          state?: string
        }
        Update: {
          created_at?: string
          id?: string
          offering_id?: string
          position?: number
          registration_id?: string
          seats?: number
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "cat_waitlist_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "cat_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cat_waitlist_registration_id_fkey"
            columns: ["registration_id"]
            isOneToOne: false
            referencedRelation: "cat_registrations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_ai_import_usage: {
        Row: {
          created_at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: number
          user_id?: string
        }
        Relationships: []
      }
      crm_assignment_cursors: {
        Row: {
          next_index: number
          service_key: string
        }
        ComputedFields: never
        Insert: {
          next_index?: number
          service_key: string
        }
        Update: {
          next_index?: number
          service_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_assignment_cursors_service_key_fkey"
            columns: ["service_key"]
            isOneToOne: true
            referencedRelation: "crm_assignment_rules"
            referencedColumns: ["service_key"]
          },
        ]
      }
      crm_assignment_rules: {
        Row: {
          enabled: boolean
          member_ids: string[]
          service_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          member_ids?: string[]
          service_key: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          member_ids?: string[]
          service_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      crm_audit: {
        Row: {
          action: string
          actor_id: string | null
          changes: NonNullable<Json>
          created_at: string
          id: string
          row_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          changes: NonNullable<Json>
          created_at?: string
          id?: string
          row_id: string
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          row_id?: string
          table_name?: string
        }
        Relationships: []
      }
      crm_billing_installments: {
        Row: {
          amount: number
          due_on: string
          id: string
          marked_at: string | null
          marked_by: string | null
          order_id: string
          payment_status: string
          seq: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          due_on: string
          id?: string
          marked_at?: string | null
          marked_by?: string | null
          order_id: string
          payment_status?: string
          seq: number
        }
        Update: {
          amount?: number
          due_on?: string
          id?: string
          marked_at?: string | null
          marked_by?: string | null
          order_id?: string
          payment_status?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_billing_installments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "crm_billing_plans"
            referencedColumns: ["order_id"]
          },
        ]
      }
      crm_billing_line_types: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          netvisor_product_code: string | null
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          netvisor_product_code?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          netvisor_product_code?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      crm_billing_ops: {
        Row: {
          actor_id: string
          created_at: string
          op_key: string
          order_id: string
          request: NonNullable<Json>
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          op_key: string
          order_id: string
          request: NonNullable<Json>
          result: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          created_at?: string
          op_key?: string
          order_id?: string
          request?: NonNullable<Json>
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "crm_billing_ops_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_billing_plans: {
        Row: {
          confirmed_at: string
          confirmed_by: string
          ends_on: string
          mode: string
          order_id: string
          starts_on: string
          total_net: number
          version: number
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          confirmed_by: string
          ends_on: string
          mode: string
          order_id: string
          starts_on: string
          total_net: number
          version?: number
        }
        Update: {
          confirmed_at?: string
          confirmed_by?: string
          ends_on?: string
          mode?: string
          order_id?: string
          starts_on?: string
          total_net?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_billing_plans_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contact_affiliations: {
        Row: {
          contact_id: string
          created_at: string
          id: string
          is_key_person: boolean
          job_title: string | null
          organization_id: string
          roles: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          id?: string
          is_key_person?: boolean
          job_title?: string | null
          organization_id: string
          roles?: string[]
          updated_at?: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          id?: string
          is_key_person?: boolean
          job_title?: string | null
          organization_id?: string
          roles?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_contact_affiliations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contact_affiliations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contact_units: {
        Row: {
          conflict: string | null
          contact_id: string
          created_at: string
          created_by: string | null
          id: string
          import_batch_id: string | null
          organization_id: string
          source_contact_id: string | null
          source_customer_no: string | null
          source_system: string | null
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          conflict?: string | null
          contact_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          import_batch_id?: string | null
          organization_id: string
          source_contact_id?: string | null
          source_customer_no?: string | null
          source_system?: string | null
          unit_id: string
        }
        Update: {
          conflict?: string | null
          contact_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          import_batch_id?: string | null
          organization_id?: string
          source_contact_id?: string | null
          source_customer_no?: string | null
          source_system?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_contact_units_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contact_units_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "crm_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contact_units_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contact_units_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "crm_org_units"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_contacts: {
        Row: {
          contact_verified_at: string | null
          contact_verified_by: string | null
          created_at: string
          edited_at: string | null
          edited_by: string | null
          email: string | null
          id: string
          interests: string[]
          name: string
          organization_id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_verified_at?: string | null
          contact_verified_by?: string | null
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          email?: string | null
          id?: string
          interests?: string[]
          name: string
          organization_id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          contact_verified_at?: string | null
          contact_verified_by?: string | null
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          email?: string | null
          id?: string
          interests?: string[]
          name?: string
          organization_id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_customer_link_ops: {
        Row: {
          actor_id: string | null
          created_at: string
          lead_id: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          lead_id: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          lead_id?: string
          op_key?: string
          request_hash?: string
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "crm_customer_link_ops_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_customer_tasks: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string
          due_at: string
          id: string
          op_key: string | null
          organization_id: string
          owner_id: string
          owner_seen_at: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by: string
          due_at: string
          id?: string
          op_key?: string | null
          organization_id: string
          owner_id: string
          owner_seen_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string
          due_at?: string
          id?: string
          op_key?: string | null
          organization_id?: string
          owner_id?: string
          owner_seen_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_customer_tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_dismissed_proposals: {
        Row: {
          created_at: string
          organization_id: string
          proposal_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          proposal_key: string
          user_id?: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          proposal_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_dismissed_proposals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_deliveries: {
        Row: {
          id: string
          kind: string
          message_id: string | null
          recipient_id: string
          run_id: string
          state: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          kind: string
          message_id?: string | null
          recipient_id: string
          run_id: string
          state?: string
        }
        Update: {
          id?: string
          kind?: string
          message_id?: string | null
          recipient_id?: string
          run_id?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_deliveries_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "crm_email_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_runs: {
        Row: {
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          kind: string
          period_key: string
          state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          period_key: string
          state?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          period_key?: string
          state?: string
        }
        Relationships: []
      }
      crm_files: {
        Row: {
          category: string
          created_at: string
          created_by: string
          delivery_id: string | null
          file_size: number
          id: string
          lead_id: string | null
          mime_type: string | null
          name: string
          organization_id: string | null
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          created_by: string
          delivery_id?: string | null
          file_size?: number
          id: string
          lead_id?: string | null
          mime_type?: string | null
          name: string
          organization_id?: string | null
          storage_path: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string
          delivery_id?: string | null
          file_size?: number
          id?: string
          lead_id?: string | null
          mime_type?: string | null
          name?: string
          organization_id?: string | null
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_files_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_files_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_files_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_framework_prices: {
        Row: {
          created_at: string
          description: string
          framework_id: string
          id: string
          line_no: number
          unit: string
          unit_price: number
          valid_from: string | null
          version_no: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          framework_id: string
          id?: string
          line_no: number
          unit?: string
          unit_price: number
          valid_from?: string | null
          version_no: number
        }
        Update: {
          created_at?: string
          description?: string
          framework_id?: string
          id?: string
          line_no?: number
          unit?: string
          unit_price?: number
          valid_from?: string | null
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_framework_prices_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "crm_frameworks"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_framework_severa_numbers: {
        Row: {
          created_at: string
          framework_id: string
          severa_number: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          framework_id: string
          severa_number: string
        }
        Update: {
          created_at?: string
          framework_id?: string
          severa_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_framework_severa_numbers_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "crm_frameworks"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_frameworks: {
        Row: {
          activated_at: string | null
          billing_mode: string | null
          cap_amount: number | null
          cap_quantity: number | null
          closed_at: string | null
          contract_ref: string | null
          created_at: string
          created_by: string | null
          estimated_value: number | null
          id: string
          model: NonNullable<Json>
          name: string
          note: string | null
          organization_id: string
          payment_terms: string | null
          production_owner_id: string
          sales_owner_id: string
          service_key: string
          source_offer_version_id: string | null
          status: string
          terms: string | null
          updated_at: string
          valid_from: string | null
          valid_to: string | null
          vat_basis: string | null
          vat_rate: number | null
          vat_reason: string | null
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          billing_mode?: string | null
          cap_amount?: number | null
          cap_quantity?: number | null
          closed_at?: string | null
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          estimated_value?: number | null
          id?: string
          model?: NonNullable<Json>
          name: string
          note?: string | null
          organization_id: string
          payment_terms?: string | null
          production_owner_id: string
          sales_owner_id: string
          service_key?: string
          source_offer_version_id?: string | null
          status?: string
          terms?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
          vat_basis?: string | null
          vat_rate?: number | null
          vat_reason?: string | null
        }
        Update: {
          activated_at?: string | null
          billing_mode?: string | null
          cap_amount?: number | null
          cap_quantity?: number | null
          closed_at?: string | null
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          estimated_value?: number | null
          id?: string
          model?: NonNullable<Json>
          name?: string
          note?: string | null
          organization_id?: string
          payment_terms?: string | null
          production_owner_id?: string
          sales_owner_id?: string
          service_key?: string
          source_offer_version_id?: string | null
          status?: string
          terms?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
          vat_basis?: string | null
          vat_rate?: number | null
          vat_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_frameworks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_frameworks_source_offer_version_id_fkey"
            columns: ["source_offer_version_id"]
            isOneToOne: false
            referencedRelation: "crm_offer_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_import_batches: {
        Row: {
          batch_kind: string
          created_at: string
          created_by: string
          file_hash: string
          file_name: string
          id: string
          row_count: number
          source_system: string
        }
        ComputedFields: never
        Insert: {
          batch_kind?: string
          created_at?: string
          created_by: string
          file_hash: string
          file_name: string
          id?: string
          row_count: number
          source_system: string
        }
        Update: {
          batch_kind?: string
          created_at?: string
          created_by?: string
          file_hash?: string
          file_name?: string
          id?: string
          row_count?: number
          source_system?: string
        }
        Relationships: []
      }
      crm_import_rows: {
        Row: {
          batch_id: string
          contact_id: string | null
          decided: Json | null
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          error: string | null
          id: string
          legacy_project_id: string | null
          organization_id: string | null
          outcome: string | null
          proposal: NonNullable<Json>
          raw: NonNullable<Json>
          row_no: number
          unit_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          contact_id?: string | null
          decided?: Json | null
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          error?: string | null
          id?: string
          legacy_project_id?: string | null
          organization_id?: string | null
          outcome?: string | null
          proposal?: NonNullable<Json>
          raw: NonNullable<Json>
          row_no: number
          unit_id?: string | null
        }
        Update: {
          batch_id?: string
          contact_id?: string | null
          decided?: Json | null
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          error?: string | null
          id?: string
          legacy_project_id?: string | null
          organization_id?: string | null
          outcome?: string | null
          proposal?: NonNullable<Json>
          raw?: NonNullable<Json>
          row_no?: number
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_import_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "crm_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_import_rows_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_import_rows_legacy_project_id_fkey"
            columns: ["legacy_project_id"]
            isOneToOne: false
            referencedRelation: "crm_legacy_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_import_rows_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_import_rows_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "crm_org_units"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_interactions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          kind: string
          lead_id: string
          occurred_at: string
          summary: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          kind: string
          lead_id: string
          occurred_at?: string
          summary: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          lead_id?: string
          occurred_at?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_interactions_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_legacy_projects: {
        Row: {
          billing_state: string | null
          contains_person_name: boolean
          contract_value: number | null
          created_at: string
          created_by: string | null
          ended_on: string | null
          id: string
          import_batch_id: string | null
          lead_id: string | null
          name: string
          organization_id: string | null
          owner_id: string | null
          path: string
          source_project_no: string
          source_raw: NonNullable<Json>
          source_system: string
          started_on: string | null
          status: string | null
          unit_id: string | null
          updated_at: string
          verified: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          billing_state?: string | null
          contains_person_name?: boolean
          contract_value?: number | null
          created_at?: string
          created_by?: string | null
          ended_on?: string | null
          id?: string
          import_batch_id?: string | null
          lead_id?: string | null
          name: string
          organization_id?: string | null
          owner_id?: string | null
          path: string
          source_project_no: string
          source_raw?: NonNullable<Json>
          source_system?: string
          started_on?: string | null
          status?: string | null
          unit_id?: string | null
          updated_at?: string
          verified?: NonNullable<Json>
        }
        Update: {
          billing_state?: string | null
          contains_person_name?: boolean
          contract_value?: number | null
          created_at?: string
          created_by?: string | null
          ended_on?: string | null
          id?: string
          import_batch_id?: string | null
          lead_id?: string | null
          name?: string
          organization_id?: string | null
          owner_id?: string | null
          path?: string
          source_project_no?: string
          source_raw?: NonNullable<Json>
          source_system?: string
          started_on?: string | null
          status?: string | null
          unit_id?: string | null
          updated_at?: string
          verified?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "crm_legacy_projects_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "crm_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_legacy_projects_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_legacy_projects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_legacy_projects_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "crm_org_units"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_manual_invoices: {
        Row: {
          id: string
          installment_id: string
          invoice_date: string
          invoice_number: string
          order_id: string
          project_number: number | null
          recorded_at: string
          recorded_by: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          installment_id: string
          invoice_date: string
          invoice_number: string
          order_id: string
          project_number?: number | null
          recorded_at?: string
          recorded_by: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          id?: string
          installment_id?: string
          invoice_date?: string
          invoice_number?: string
          order_id?: string
          project_number?: number | null
          recorded_at?: string
          recorded_by?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_manual_invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_netvisor_customers: {
        Row: {
          created_at: string
          created_by: string
          environment: string
          id: string
          last_error: string | null
          netvisor_code: string | null
          netvisor_key: string | null
          organisation_id: string
          organization_id: string
          payload_hash: string
          snapshot: NonNullable<Json>
          started_at: string
          state: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          environment: string
          id?: string
          last_error?: string | null
          netvisor_code?: string | null
          netvisor_key?: string | null
          organisation_id: string
          organization_id: string
          payload_hash: string
          snapshot: NonNullable<Json>
          started_at?: string
          state?: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          environment?: string
          id?: string
          last_error?: string | null
          netvisor_code?: string | null
          netvisor_key?: string | null
          organisation_id?: string
          organization_id?: string
          payload_hash?: string
          snapshot?: NonNullable<Json>
          started_at?: string
          state?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_netvisor_customers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_netvisor_products: {
        Row: {
          created_at: string
          created_by: string
          environment: string
          id: string
          last_error: string | null
          netvisor_key: string | null
          organisation_id: string
          payload_hash: string
          product_code: string
          product_id: string
          snapshot: NonNullable<Json>
          started_at: string
          state: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          environment: string
          id?: string
          last_error?: string | null
          netvisor_key?: string | null
          organisation_id: string
          payload_hash: string
          product_code: string
          product_id: string
          snapshot: NonNullable<Json>
          started_at?: string
          state?: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          environment?: string
          id?: string
          last_error?: string | null
          netvisor_key?: string | null
          organisation_id?: string
          payload_hash?: string
          product_code?: string
          product_id?: string
          snapshot?: NonNullable<Json>
          started_at?: string
          state?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_netvisor_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "cat_products"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_netvisor_release: {
        Row: {
          changed_at: string
          id: boolean
          note: string | null
          production_open: boolean
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          id?: boolean
          note?: string | null
          production_open?: boolean
        }
        Update: {
          changed_at?: string
          id?: boolean
          note?: string | null
          production_open?: boolean
        }
        Relationships: []
      }
      crm_netvisor_transfers: {
        Row: {
          checked_at: string | null
          created_at: string
          created_by: string
          environment: string
          id: string
          installment_id: string
          last_error: string | null
          netvisor_invoice_number: string | null
          netvisor_key: string | null
          order_id: string
          organisation_id: string
          payload_hash: string
          project_number: number | null
          reference: string
          snapshot: NonNullable<Json>
          state: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          created_at?: string
          created_by: string
          environment: string
          id?: string
          installment_id: string
          last_error?: string | null
          netvisor_invoice_number?: string | null
          netvisor_key?: string | null
          order_id: string
          organisation_id: string
          payload_hash: string
          project_number?: number | null
          reference: string
          snapshot: NonNullable<Json>
          state?: string
          verified_at?: string | null
        }
        Update: {
          checked_at?: string | null
          created_at?: string
          created_by?: string
          environment?: string
          id?: string
          installment_id?: string
          last_error?: string | null
          netvisor_invoice_number?: string | null
          netvisor_key?: string | null
          order_id?: string
          organisation_id?: string
          payload_hash?: string
          project_number?: number | null
          reference?: string
          snapshot?: NonNullable<Json>
          state?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_netvisor_transfers_installment_id_fkey"
            columns: ["installment_id"]
            isOneToOne: true
            referencedRelation: "crm_billing_installments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_netvisor_transfers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_notifications: {
        Row: {
          created_at: string
          emailed_at: string | null
          id: string
          kind: string
          lead_id: string
          read_at: string | null
          recipient_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emailed_at?: string | null
          id?: string
          kind: string
          lead_id: string
          read_at?: string | null
          recipient_id: string
        }
        Update: {
          created_at?: string
          emailed_at?: string | null
          id?: string
          kind?: string
          lead_id?: string
          read_at?: string | null
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_notifications_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_offer_edit_ops: {
        Row: {
          actor_id: string
          created_at: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          created_at?: string
          op_key?: string
          request_hash?: string
          result?: NonNullable<Json>
        }
        Relationships: []
      }
      crm_offer_import_ops: {
        Row: {
          actor_id: string
          created_at: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          created_at?: string
          op_key?: string
          request_hash?: string
          result?: NonNullable<Json>
        }
        Relationships: []
      }
      crm_offer_version_lines: {
        Row: {
          created_at: string
          description: string
          id: string
          line_no: number
          quantity: number
          unit_price: number
          version_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          line_no: number
          quantity: number
          unit_price: number
          version_id: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          line_no?: number
          quantity?: number
          unit_price?: number
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_offer_version_lines_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "crm_offer_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_offer_versions: {
        Row: {
          approval_method: string | null
          approval_note: string | null
          approved_at: string | null
          approved_by: string | null
          billing_installments: NonNullable<Json>
          billing_mode: string | null
          contact_id: string | null
          content: string | null
          created_at: string
          created_by: string | null
          delivery_details: Json | null
          edit_revision: number
          ends_on: string | null
          id: string
          imported: boolean
          offer_id: string
          organization_id: string | null
          payment_terms: string | null
          service_key: string | null
          starts_on: string | null
          terms: string | null
          vat_basis: string | null
          vat_rate: number | null
          vat_reason: string | null
          version_no: number
        }
        ComputedFields: never
        Insert: {
          approval_method?: string | null
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          billing_installments?: NonNullable<Json>
          billing_mode?: string | null
          contact_id?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          delivery_details?: Json | null
          edit_revision?: number
          ends_on?: string | null
          id?: string
          imported?: boolean
          offer_id: string
          organization_id?: string | null
          payment_terms?: string | null
          service_key?: string | null
          starts_on?: string | null
          terms?: string | null
          vat_basis?: string | null
          vat_rate?: number | null
          vat_reason?: string | null
          version_no: number
        }
        Update: {
          approval_method?: string | null
          approval_note?: string | null
          approved_at?: string | null
          approved_by?: string | null
          billing_installments?: NonNullable<Json>
          billing_mode?: string | null
          contact_id?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          delivery_details?: Json | null
          edit_revision?: number
          ends_on?: string | null
          id?: string
          imported?: boolean
          offer_id?: string
          organization_id?: string | null
          payment_terms?: string | null
          service_key?: string | null
          starts_on?: string | null
          terms?: string | null
          vat_basis?: string | null
          vat_rate?: number | null
          vat_reason?: string | null
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_offer_versions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_offer_versions_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "crm_offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_offer_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_offers: {
        Row: {
          amount: number
          copied_from_offer_id: string | null
          created_at: string
          created_by: string | null
          expected_close: string
          id: string
          lead_id: string
          probability: number
          product_id: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          copied_from_offer_id?: string | null
          created_at?: string
          created_by?: string | null
          expected_close: string
          id?: string
          lead_id: string
          probability?: number
          product_id?: string | null
          status?: string
          title: string
        }
        Update: {
          amount?: number
          copied_from_offer_id?: string | null
          created_at?: string
          created_by?: string | null
          expected_close?: string
          id?: string
          lead_id?: string
          probability?: number
          product_id?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_offers_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_offers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "cat_products"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_order_command_ops: {
        Row: {
          actor_id: string
          created_at: string
          op_key: string
          order_id: string
          request: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          op_key: string
          order_id: string
          request: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          created_at?: string
          op_key?: string
          order_id?: string
          request?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "crm_order_command_ops_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_order_lines: {
        Row: {
          created_at: string
          description: string
          id: string
          line_no: number
          line_type_id: string | null
          order_id: string
          quantity: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          line_no: number
          line_type_id?: string | null
          order_id: string
          quantity: number
          unit_price: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          line_no?: number
          line_type_id?: string | null
          order_id?: string
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_order_lines_line_type_id_fkey"
            columns: ["line_type_id"]
            isOneToOne: false
            referencedRelation: "crm_billing_line_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_order_lines_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_orders: {
        Row: {
          approval_differences: Json | null
          billing_installments: Json | null
          billing_mode: string | null
          cancelled_at: string | null
          change_approval_method: string | null
          change_approval_reference: string | null
          change_approved_at: string | null
          change_approved_by: string | null
          confirmed_at: string
          confirmed_by: string
          contact_id: string
          created_at: string
          ends_on: string | null
          framework_exception: string | null
          framework_id: string | null
          framework_price_version: number | null
          id: string
          idempotency_key: string
          lead_id: string
          offer_version_id: string
          organization_id: string
          owner_id: string
          payment_terms: string
          product_id: string | null
          service_key: string
          source_offer_version_id: string | null
          starts_on: string
          terms: string
          total_net: number
          vat_basis: string
          vat_rate: number
          vat_reason: string | null
        }
        ComputedFields: never
        Insert: {
          approval_differences?: Json | null
          billing_installments?: Json | null
          billing_mode?: string | null
          cancelled_at?: string | null
          change_approval_method?: string | null
          change_approval_reference?: string | null
          change_approved_at?: string | null
          change_approved_by?: string | null
          confirmed_at?: string
          confirmed_by: string
          contact_id: string
          created_at?: string
          ends_on?: string | null
          framework_exception?: string | null
          framework_id?: string | null
          framework_price_version?: number | null
          id?: string
          idempotency_key: string
          lead_id: string
          offer_version_id: string
          organization_id: string
          owner_id: string
          payment_terms: string
          product_id?: string | null
          service_key: string
          source_offer_version_id?: string | null
          starts_on: string
          terms: string
          total_net: number
          vat_basis: string
          vat_rate: number
          vat_reason?: string | null
        }
        Update: {
          approval_differences?: Json | null
          billing_installments?: Json | null
          billing_mode?: string | null
          cancelled_at?: string | null
          change_approval_method?: string | null
          change_approval_reference?: string | null
          change_approved_at?: string | null
          change_approved_by?: string | null
          confirmed_at?: string
          confirmed_by?: string
          contact_id?: string
          created_at?: string
          ends_on?: string | null
          framework_exception?: string | null
          framework_id?: string | null
          framework_price_version?: number | null
          id?: string
          idempotency_key?: string
          lead_id?: string
          offer_version_id?: string
          organization_id?: string
          owner_id?: string
          payment_terms?: string
          product_id?: string | null
          service_key?: string
          source_offer_version_id?: string | null
          starts_on?: string
          terms?: string
          total_net?: number
          vat_basis?: string
          vat_rate?: number
          vat_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_orders_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_orders_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "crm_frameworks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_orders_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_orders_offer_version_id_fkey"
            columns: ["offer_version_id"]
            isOneToOne: true
            referencedRelation: "crm_offer_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_orders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "cat_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_orders_source_offer_version_id_fkey"
            columns: ["source_offer_version_id"]
            isOneToOne: false
            referencedRelation: "crm_offer_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_org_units: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          city: string | null
          created_at: string
          created_by: string | null
          id: string
          import_batch_id: string | null
          name: string
          organization_id: string
          owner_id: string | null
          postal_code: string | null
          source_customer_no: string | null
          source_system: string | null
          street: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          import_batch_id?: string | null
          name: string
          organization_id: string
          owner_id?: string | null
          postal_code?: string | null
          source_customer_no?: string | null
          source_system?: string | null
          street?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          import_batch_id?: string | null
          name?: string
          organization_id?: string
          owner_id?: string | null
          postal_code?: string | null
          source_customer_no?: string | null
          source_system?: string | null
          street?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_org_units_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "crm_import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_org_units_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_organizations: {
        Row: {
          business_id: string | null
          country_code: string
          created_at: string
          einvoice_address: string | null
          einvoice_operator: string | null
          foreign_registration_id: string | null
          id: string
          name: string
          owner_id: string | null
          registry_business_line: string | null
          registry_checked_at: string | null
          registry_city: string | null
          registry_company_form: string | null
          registry_name: string | null
          registry_postal_code: string | null
          registry_status: string | null
          registry_street: string | null
          registry_website: string | null
          size_class: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          country_code?: string
          created_at?: string
          einvoice_address?: string | null
          einvoice_operator?: string | null
          foreign_registration_id?: string | null
          id?: string
          name: string
          owner_id?: string | null
          registry_business_line?: string | null
          registry_checked_at?: string | null
          registry_city?: string | null
          registry_company_form?: string | null
          registry_name?: string | null
          registry_postal_code?: string | null
          registry_status?: string | null
          registry_street?: string | null
          registry_website?: string | null
          size_class?: string
          updated_at?: string
        }
        Update: {
          business_id?: string | null
          country_code?: string
          created_at?: string
          einvoice_address?: string | null
          einvoice_operator?: string | null
          foreign_registration_id?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          registry_business_line?: string | null
          registry_checked_at?: string | null
          registry_city?: string | null
          registry_company_form?: string | null
          registry_name?: string | null
          registry_postal_code?: string | null
          registry_status?: string | null
          registry_street?: string | null
          registry_website?: string | null
          size_class?: string
          updated_at?: string
        }
        Relationships: []
      }
      crm_production_handoffs: {
        Row: {
          cancelled_at: string | null
          cancelled_by: string | null
          company_deferred_at: string | null
          company_deferred_by: string | null
          company_deferred_reason: string | null
          company_programme_id: string | null
          company_response_at: string | null
          company_response_by: string | null
          company_return_reason: string | null
          company_revision: number
          company_state: string | null
          handed_at: string
          handed_by: string
          id: string
          mt_response_at: string | null
          mt_response_by: string | null
          mt_return_reason: string | null
          mt_revision: number
          mt_state: string | null
          note: string | null
          order_id: string
          production_owner_id: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          company_deferred_at?: string | null
          company_deferred_by?: string | null
          company_deferred_reason?: string | null
          company_programme_id?: string | null
          company_response_at?: string | null
          company_response_by?: string | null
          company_return_reason?: string | null
          company_revision?: number
          company_state?: string | null
          handed_at?: string
          handed_by?: string
          id?: string
          mt_response_at?: string | null
          mt_response_by?: string | null
          mt_return_reason?: string | null
          mt_revision?: number
          mt_state?: string | null
          note?: string | null
          order_id: string
          production_owner_id: string
        }
        Update: {
          cancelled_at?: string | null
          cancelled_by?: string | null
          company_deferred_at?: string | null
          company_deferred_by?: string | null
          company_deferred_reason?: string | null
          company_programme_id?: string | null
          company_response_at?: string | null
          company_response_by?: string | null
          company_return_reason?: string | null
          company_revision?: number
          company_state?: string | null
          handed_at?: string
          handed_by?: string
          id?: string
          mt_response_at?: string | null
          mt_response_by?: string | null
          mt_return_reason?: string | null
          mt_revision?: number
          mt_state?: string | null
          note?: string | null
          order_id?: string
          production_owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_production_handoffs_company_programme_id_fkey"
            columns: ["company_programme_id"]
            isOneToOne: false
            referencedRelation: "prod_programme_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_production_handoffs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_register_ops: {
        Row: {
          actor_id: string
          created_at: string
          kind: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          kind: string
          op_key: string
          request_hash: string
          result: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          created_at?: string
          kind?: string
          op_key?: string
          request_hash?: string
          result?: NonNullable<Json>
        }
        Relationships: []
      }
      crm_sales_goals: {
        Row: {
          id: string
          leads_target: number
          month: string
          revenue_target: number
          service_key: string
          updated_at: string
          wins_target: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          leads_target: number
          month: string
          revenue_target: number
          service_key: string
          updated_at?: string
          wins_target: number
        }
        Update: {
          id?: string
          leads_target?: number
          month?: string
          revenue_target?: number
          service_key?: string
          updated_at?: string
          wins_target?: number
        }
        Relationships: []
      }
      crm_sales_work_ops: {
        Row: {
          created_at: string
          created_by: string
          lead_id: string
          op_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          lead_id: string
          op_key: string
        }
        Update: {
          created_at?: string
          created_by?: string
          lead_id?: string
          op_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_sales_work_ops_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_source_documents: {
        Row: {
          created_at: string
          created_by: string
          file_size: number | null
          id: string
          import_op_key: string
          kind: string
          lead_id: string
          offer_id: string | null
          original_name: string | null
          storage_path: string | null
          text_content: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          file_size?: number | null
          id?: string
          import_op_key: string
          kind: string
          lead_id: string
          offer_id?: string | null
          original_name?: string | null
          storage_path?: string | null
          text_content: string
        }
        Update: {
          created_at?: string
          created_by?: string
          file_size?: number | null
          id?: string
          import_op_key?: string
          kind?: string
          lead_id?: string
          offer_id?: string | null
          original_name?: string | null
          storage_path?: string | null
          text_content?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_source_documents_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_source_documents_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "crm_offers"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_tasks: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          due_at: string
          id: string
          lead_id: string
          owner_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_at: string
          id?: string
          lead_id: string
          owner_id: string
          title: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string
          id?: string
          lead_id?: string
          owner_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_vat_rate_checks: {
        Row: {
          applied: boolean
          checked_at: string
          checked_by: string
          differs: boolean
          found: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          applied?: boolean
          checked_at?: string
          checked_by: string
          differs: boolean
          found: NonNullable<Json>
          id?: string
        }
        Update: {
          applied?: boolean
          checked_at?: string
          checked_by?: string
          differs?: boolean
          found?: NonNullable<Json>
          id?: string
        }
        Relationships: []
      }
      crm_vat_rates: {
        Row: {
          active: boolean
          confirmed_at: string
          confirmed_by: string | null
          id: string
          kind: string
          rate: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          confirmed_at?: string
          confirmed_by?: string | null
          id?: string
          kind: string
          rate: number
        }
        Update: {
          active?: boolean
          confirmed_at?: string
          confirmed_by?: string | null
          id?: string
          kind?: string
          rate?: number
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      exp_approvals: {
        Row: {
          approver_name: string
          card_id: string
          conditions: string | null
          contract_id: string | null
          created_at: string
          decided_on: string
          decision: string
          document_name: string | null
          document_path: string | null
          expert_id: string
          id: string
          note: string | null
          party: string
          recorded_by: string
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          role: string
          snapshot: Json | null
          valid_until: string | null
          version_id: string
        }
        ComputedFields: never
        Insert: {
          approver_name: string
          card_id: string
          conditions?: string | null
          contract_id?: string | null
          created_at?: string
          decided_on: string
          decision: string
          document_name?: string | null
          document_path?: string | null
          expert_id: string
          id?: string
          note?: string | null
          party: string
          recorded_by: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role: string
          snapshot?: Json | null
          valid_until?: string | null
          version_id: string
        }
        Update: {
          approver_name?: string
          card_id?: string
          conditions?: string | null
          contract_id?: string | null
          created_at?: string
          decided_on?: string
          decision?: string
          document_name?: string | null
          document_path?: string | null
          expert_id?: string
          id?: string
          note?: string | null
          party?: string
          recorded_by?: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role?: string
          snapshot?: Json | null
          valid_until?: string | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exp_approvals_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "exp_service_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_approvals_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "exp_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_approvals_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_approvals_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "exp_card_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_assignment_events: {
        Row: {
          action: string
          actor_id: string | null
          assignment_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          assignment_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          reason?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          assignment_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_assignment_events_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "exp_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_assignments: {
        Row: {
          approval_reason: string | null
          approved_at: string | null
          approved_by: string | null
          billing_org_id: string | null
          conflict_reasons: string[]
          created_at: string
          expert_accepted_at: string | null
          expert_id: string
          id: string
          needs_approval: boolean
          performing_org_id: string | null
          requested_by: string
          session_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_reason?: string | null
          approved_at?: string | null
          approved_by?: string | null
          billing_org_id?: string | null
          conflict_reasons?: string[]
          created_at?: string
          expert_accepted_at?: string | null
          expert_id: string
          id?: string
          needs_approval?: boolean
          performing_org_id?: string | null
          requested_by: string
          session_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          approval_reason?: string | null
          approved_at?: string | null
          approved_by?: string | null
          billing_org_id?: string | null
          conflict_reasons?: string[]
          created_at?: string
          expert_accepted_at?: string | null
          expert_id?: string
          id?: string
          needs_approval?: boolean
          performing_org_id?: string | null
          requested_by?: string
          session_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exp_assignments_billing_org_id_fkey"
            columns: ["billing_org_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_assignments_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_assignments_performing_org_id_fkey"
            columns: ["performing_org_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_assignments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_assignments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_trainer_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      exp_availability: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string
          expert_id: string
          id: string
          kind: string
          note: string | null
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at: string
          expert_id: string
          id?: string
          kind: string
          note?: string | null
          starts_at: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string
          expert_id?: string
          id?: string
          kind?: string
          note?: string | null
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exp_availability_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_card_versions: {
        Row: {
          card_id: string
          created_at: string
          created_by: string | null
          id: string
          published_at: string | null
          published_by: string | null
          roles: string[]
          source_note: string | null
          state: string
          valid_from: string | null
          valid_to: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          card_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          published_at?: string | null
          published_by?: string | null
          roles?: string[]
          source_note?: string | null
          state?: string
          valid_from?: string | null
          valid_to?: string | null
          version: number
        }
        Update: {
          card_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          published_at?: string | null
          published_by?: string | null
          roles?: string[]
          source_note?: string | null
          state?: string
          valid_from?: string | null
          valid_to?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "exp_card_versions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "exp_service_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_commercial_terms: {
        Row: {
          contract_ref: string | null
          created_at: string
          day_rate: number | null
          expert_id: string
          hour_rate: number | null
          id: string
          note: string | null
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          contract_ref?: string | null
          created_at?: string
          day_rate?: number | null
          expert_id: string
          hour_rate?: number | null
          id?: string
          note?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          contract_ref?: string | null
          created_at?: string
          day_rate?: number | null
          expert_id?: string
          hour_rate?: number | null
          id?: string
          note?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_commercial_terms_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_contracts: {
        Row: {
          archived_at: string | null
          card_id: string
          contract_ref: string | null
          created_at: string
          created_by: string | null
          customer_name: string
          id: string
          name: string
          note: string | null
          organization_id: string | null
          updated_at: string
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          card_id: string
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          customer_name: string
          id?: string
          name: string
          note?: string | null
          organization_id?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          archived_at?: string | null
          card_id?: string
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          customer_name?: string
          id?: string
          name?: string
          note?: string | null
          organization_id?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_contracts_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "exp_service_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_contracts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_evidence: {
        Row: {
          created_at: string
          created_by: string | null
          detail: string | null
          ended_on: string | null
          expert_id: string
          file_name: string | null
          file_path: string | null
          id: string
          issued_on: string | null
          issuer: string | null
          kind: string
          level: number | null
          source: string
          started_on: string | null
          state: string
          template_ids: string[]
          title: string
          updated_at: string
          valid_until: string | null
          verified_at: string | null
          verified_by: string | null
          verify_note: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          detail?: string | null
          ended_on?: string | null
          expert_id: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          issued_on?: string | null
          issuer?: string | null
          kind: string
          level?: number | null
          source: string
          started_on?: string | null
          state: string
          template_ids?: string[]
          title: string
          updated_at?: string
          valid_until?: string | null
          verified_at?: string | null
          verified_by?: string | null
          verify_note?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          detail?: string | null
          ended_on?: string | null
          expert_id?: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          issued_on?: string | null
          issuer?: string | null
          kind?: string
          level?: number | null
          source?: string
          started_on?: string | null
          state?: string
          template_ids?: string[]
          title?: string
          updated_at?: string
          valid_until?: string | null
          verified_at?: string | null
          verified_by?: string | null
          verify_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_evidence_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_expert_affiliations: {
        Row: {
          authority: string
          confirm_note: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          expert_id: string
          id: string
          invoices: boolean
          kind: string
          note: string | null
          organization_id: string
          title: string | null
          updated_at: string
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          authority?: string
          confirm_note?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          expert_id: string
          id?: string
          invoices?: boolean
          kind: string
          note?: string | null
          organization_id: string
          title?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          authority?: string
          confirm_note?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          expert_id?: string
          id?: string
          invoices?: boolean
          kind?: string
          note?: string | null
          organization_id?: string
          title?: string | null
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_expert_affiliations_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_expert_affiliations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_expert_skills: {
        Row: {
          expert_id: string
          level: number
          skill_id: string
        }
        ComputedFields: never
        Insert: {
          expert_id: string
          level: number
          skill_id: string
        }
        Update: {
          expert_id?: string
          level?: number
          skill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exp_expert_skills_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_expert_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "exp_skills"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_experts: {
        Row: {
          audiences: string | null
          capacity_note: string | null
          consent_at: string | null
          created_at: string
          created_by: string | null
          delivery_modes: string[]
          email: string | null
          experience: string | null
          id: string
          industries: string | null
          industry_tags: string[]
          kind: string
          languages: string[]
          name: string
          open_to_work: boolean
          organization: string | null
          phone: string | null
          portal_user_id: string | null
          profile_confirmed_at: string | null
          qualifications: string | null
          recheck_fields: string[]
          recheck_since: string | null
          region: string
          remote_ok: boolean
          review_by: string | null
          review_changed_at: string | null
          review_note: string | null
          review_state: string
          source: string
          specialties: string | null
          status: string
          submitted_at: string | null
          updated_at: string
          user_id: string | null
          verification_note: string | null
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          audiences?: string | null
          capacity_note?: string | null
          consent_at?: string | null
          created_at?: string
          created_by?: string | null
          delivery_modes?: string[]
          email?: string | null
          experience?: string | null
          id?: string
          industries?: string | null
          industry_tags?: string[]
          kind: string
          languages?: string[]
          name: string
          open_to_work?: boolean
          organization?: string | null
          phone?: string | null
          portal_user_id?: string | null
          profile_confirmed_at?: string | null
          qualifications?: string | null
          recheck_fields?: string[]
          recheck_since?: string | null
          region: string
          remote_ok?: boolean
          review_by?: string | null
          review_changed_at?: string | null
          review_note?: string | null
          review_state?: string
          source?: string
          specialties?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id?: string | null
          verification_note?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          audiences?: string | null
          capacity_note?: string | null
          consent_at?: string | null
          created_at?: string
          created_by?: string | null
          delivery_modes?: string[]
          email?: string | null
          experience?: string | null
          id?: string
          industries?: string | null
          industry_tags?: string[]
          kind?: string
          languages?: string[]
          name?: string
          open_to_work?: boolean
          organization?: string | null
          phone?: string | null
          portal_user_id?: string | null
          profile_confirmed_at?: string | null
          qualifications?: string | null
          recheck_fields?: string[]
          recheck_since?: string | null
          region?: string
          remote_ok?: boolean
          review_by?: string | null
          review_changed_at?: string | null
          review_note?: string | null
          review_state?: string
          source?: string
          specialties?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id?: string | null
          verification_note?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      exp_industries: {
        Row: {
          created_at: string
          group_name: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_name?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          group_name?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      exp_invites: {
        Row: {
          created_at: string
          created_by: string | null
          expert_id: string
          expires_at: string
          id: string
          revoked_at: string | null
          token_hash: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expert_id: string
          expires_at: string
          id?: string
          revoked_at?: string | null
          token_hash: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expert_id?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          token_hash?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_invites_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_judgments: {
        Row: {
          decided_at: string
          decided_by: string
          decision: string
          evidence_ids: string[]
          expert_id: string
          id: string
          reason: string
          requirement_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string
          decided_by: string
          decision: string
          evidence_ids?: string[]
          expert_id: string
          id?: string
          reason: string
          requirement_id: string
        }
        Update: {
          decided_at?: string
          decided_by?: string
          decision?: string
          evidence_ids?: string[]
          expert_id?: string
          id?: string
          reason?: string
          requirement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exp_judgments_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_judgments_requirement_id_fkey"
            columns: ["requirement_id"]
            isOneToOne: false
            referencedRelation: "exp_requirements"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_org_agreements: {
        Row: {
          contract_ref: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          note: string | null
          organization_id: string
          own_entity_id: string | null
          title: string
          updated_at: string
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          note?: string | null
          organization_id: string
          own_entity_id?: string | null
          title: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          contract_ref?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          organization_id?: string
          own_entity_id?: string | null
          title?: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_org_agreements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_org_agreements_own_entity_id_fkey"
            columns: ["own_entity_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_org_commercial_terms: {
        Row: {
          contract_ref: string | null
          created_at: string
          day_rate: number | null
          hour_rate: number | null
          id: string
          note: string | null
          organization_id: string
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          contract_ref?: string | null
          created_at?: string
          day_rate?: number | null
          hour_rate?: number | null
          id?: string
          note?: string | null
          organization_id: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          contract_ref?: string | null
          created_at?: string
          day_rate?: number | null
          hour_rate?: number | null
          id?: string
          note?: string | null
          organization_id?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_org_commercial_terms_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_org_partners: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          organization_id: string
          own_entity: boolean
          relations: string[]
          service_areas: string[]
          state: string
          updated_at: string
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          organization_id: string
          own_entity?: boolean
          relations?: string[]
          service_areas?: string[]
          state?: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          organization_id?: string
          own_entity?: boolean
          relations?: string[]
          service_areas?: string[]
          state?: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_org_partners_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_org_references: {
        Row: {
          created_at: string
          created_by: string | null
          customer_name: string | null
          description: string | null
          ended_on: string | null
          id: string
          organization_id: string
          proof: string | null
          started_on: string | null
          state: string
          title: string
          updated_at: string
          verified_at: string | null
          verified_by: string | null
          verify_note: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_name?: string | null
          description?: string | null
          ended_on?: string | null
          id?: string
          organization_id: string
          proof?: string | null
          started_on?: string | null
          state?: string
          title: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          verify_note?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_name?: string | null
          description?: string | null
          ended_on?: string | null
          id?: string
          organization_id?: string
          proof?: string | null
          started_on?: string | null
          state?: string
          title?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
          verify_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exp_org_references_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "crm_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_req_templates: {
        Row: {
          archived_at: string | null
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          rule: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          rule?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          rule?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      exp_requirements: {
        Row: {
          category: string
          contract_id: string | null
          created_at: string
          created_by: string | null
          detail: string | null
          id: string
          mandatory: boolean
          name: string
          open_interpretation: string | null
          origin_id: string | null
          overrides_id: string | null
          role: string | null
          rule: NonNullable<Json>
          sort: number
          template_id: string
          version_id: string
          waived: boolean
        }
        ComputedFields: never
        Insert: {
          category: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          detail?: string | null
          id?: string
          mandatory?: boolean
          name: string
          open_interpretation?: string | null
          origin_id?: string | null
          overrides_id?: string | null
          role?: string | null
          rule: NonNullable<Json>
          sort?: number
          template_id: string
          version_id: string
          waived?: boolean
        }
        Update: {
          category?: string
          contract_id?: string | null
          created_at?: string
          created_by?: string | null
          detail?: string | null
          id?: string
          mandatory?: boolean
          name?: string
          open_interpretation?: string | null
          origin_id?: string | null
          overrides_id?: string | null
          role?: string | null
          rule?: NonNullable<Json>
          sort?: number
          template_id?: string
          version_id?: string
          waived?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "exp_requirements_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "exp_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_requirements_overrides_id_fkey"
            columns: ["overrides_id"]
            isOneToOne: false
            referencedRelation: "exp_requirements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_requirements_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "exp_req_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_requirements_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "exp_card_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      exp_service_cards: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          product_id: string | null
          template_key: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          product_id?: string | null
          template_key?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          product_id?: string | null
          template_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exp_service_cards_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "cat_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_service_cards_template_key_fkey"
            columns: ["template_key"]
            isOneToOne: false
            referencedRelation: "prod_templates"
            referencedColumns: ["key"]
          },
        ]
      }
      exp_skills: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      exp_template_fit: {
        Row: {
          approved_at: string
          approved_by: string | null
          expert_id: string
          status: string
          template_key: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          approved_by?: string | null
          expert_id: string
          status: string
          template_key: string
        }
        Update: {
          approved_at?: string
          approved_by?: string | null
          expert_id?: string
          status?: string
          template_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "exp_template_fit_expert_id_fkey"
            columns: ["expert_id"]
            isOneToOne: false
            referencedRelation: "exp_experts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exp_template_fit_template_key_fkey"
            columns: ["template_key"]
            isOneToOne: false
            referencedRelation: "prod_templates"
            referencedColumns: ["key"]
          },
        ]
      }
      lead_activity: {
        Row: {
          actor_id: string | null
          changes: NonNullable<Json>
          created_at: string
          id: string
          lead_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          changes: NonNullable<Json>
          created_at?: string
          id?: string
          lead_id: string
        }
        Update: {
          actor_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          lead_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_activity_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_campaigns: {
        Row: {
          ad_campaign_id: string | null
          ad_campaign_name: string | null
          created_at: string
          created_by: string | null
          id: string
          landing_path: string
          name: string
          platform: string | null
          service_key: string
          utm_campaign: string
          utm_medium: string
          utm_source: string
        }
        ComputedFields: never
        Insert: {
          ad_campaign_id?: string | null
          ad_campaign_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          landing_path: string
          name: string
          platform?: string | null
          service_key: string
          utm_campaign: string
          utm_medium: string
          utm_source: string
        }
        Update: {
          ad_campaign_id?: string | null
          ad_campaign_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          landing_path?: string
          name?: string
          platform?: string | null
          service_key?: string
          utm_campaign?: string
          utm_medium?: string
          utm_source?: string
        }
        Relationships: []
      }
      marketing_events: {
        Row: {
          created_at: string
          device: string | null
          event: string
          id: string
          path: string | null
          props: NonNullable<Json>
          referrer_host: string | null
          session_id: string
          utm_campaign: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device?: string | null
          event: string
          id?: string
          path?: string | null
          props?: NonNullable<Json>
          referrer_host?: string | null
          session_id: string
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          created_at?: string
          device?: string | null
          event?: string
          id?: string
          path?: string | null
          props?: NonNullable<Json>
          referrer_host?: string | null
          session_id?: string
          utm_campaign?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: []
      }
      mkt_ai_usage: {
        Row: {
          created_at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      mkt_audience_contacts: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          first_name: string | null
          id: string
          import_batch: string | null
          last_name: string | null
          marketing_status: string
          organization: string | null
          phone: string | null
          source: string
          status_changed_at: string | null
          status_changed_by: string | null
          status_note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          first_name?: string | null
          id?: string
          import_batch?: string | null
          last_name?: string | null
          marketing_status?: string
          organization?: string | null
          phone?: string | null
          source?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_note?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          first_name?: string | null
          id?: string
          import_batch?: string | null
          last_name?: string | null
          marketing_status?: string
          organization?: string | null
          phone?: string | null
          source?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_note?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      mkt_audience_import_staging: {
        Row: {
          audience_key: string
          email: string
          first_name: string | null
          last_name: string | null
          phone: string | null
          source_list: string
        }
        ComputedFields: never
        Insert: {
          audience_key: string
          email: string
          first_name?: string | null
          last_name?: string | null
          phone?: string | null
          source_list: string
        }
        Update: {
          audience_key?: string
          email?: string
          first_name?: string | null
          last_name?: string | null
          phone?: string | null
          source_list?: string
        }
        Relationships: []
      }
      mkt_audience_members: {
        Row: {
          added_at: string
          added_by: string | null
          audience_id: string
          contact_id: string
          import_batch: string | null
          source_lists: string[]
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          audience_id: string
          contact_id: string
          import_batch?: string | null
          source_lists?: string[]
        }
        Update: {
          added_at?: string
          added_by?: string | null
          audience_id?: string
          contact_id?: string
          import_batch?: string | null
          source_lists?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "mkt_audience_members_audience_id_fkey"
            columns: ["audience_id"]
            isOneToOne: false
            referencedRelation: "mkt_audiences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_audience_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "mkt_audience_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_audiences: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          name: string
          sort?: number
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          name?: string
          sort?: number
        }
        Relationships: []
      }
      mkt_drafts: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          audience: string
          body: string
          checks: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          kind: string
          op_key: string
          published_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          service_key: string | null
          status: string
          title: string
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          audience?: string
          body: string
          checks?: NonNullable<Json>
          created_at?: string
          created_by: string
          id?: string
          kind: string
          op_key: string
          published_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          service_key?: string | null
          status?: string
          title?: string
          topic: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          audience?: string
          body?: string
          checks?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          op_key?: string
          published_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          service_key?: string | null
          status?: string
          title?: string
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      mkt_reviews: {
        Row: {
          created_at: string
          created_by: string
          figures: NonNullable<Json>
          id: string
          op_key: string
          period_days: number
          result: NonNullable<Json>
          service_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          figures: NonNullable<Json>
          id?: string
          op_key: string
          period_days: number
          result: NonNullable<Json>
          service_key: string
        }
        Update: {
          created_at?: string
          created_by?: string
          figures?: NonNullable<Json>
          id?: string
          op_key?: string
          period_days?: number
          result?: NonNullable<Json>
          service_key?: string
        }
        Relationships: []
      }
      pks_adviser_usage: {
        Row: {
          bucket_key: string
          request_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          request_count?: number
          window_start: string
        }
        Update: {
          bucket_key?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      prod_actuals: {
        Row: {
          attendees: number
          created_at: string
          held: boolean
          hours: number
          id: string
          note: string | null
          recorded_by: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          attendees: number
          created_at?: string
          held: boolean
          hours: number
          id?: string
          note?: string | null
          recorded_by?: string | null
          session_id: string
        }
        Update: {
          attendees?: number
          created_at?: string
          held?: boolean
          hours?: number
          id?: string
          note?: string | null
          recorded_by?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_actuals_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "prod_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_actuals_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "prod_trainer_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      prod_attendance: {
        Row: {
          hours: number
          id: string
          note: string | null
          participant_id: string
          recorded_at: string
          recorded_by: string | null
          session_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          hours?: number
          id?: string
          note?: string | null
          participant_id: string
          recorded_at?: string
          recorded_by?: string | null
          session_id: string
          status: string
        }
        Update: {
          hours?: number
          id?: string
          note?: string | null
          participant_id?: string
          recorded_at?: string
          recorded_by?: string | null
          session_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_attendance_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "prod_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_attendance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_attendance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_trainer_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      prod_billing_readiness: {
        Row: {
          billing_ready: boolean
          checked_at: string | null
          checked_by: string | null
          delivery_id: string
          id: string
          note: string | null
          payment_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_ready?: boolean
          checked_at?: string | null
          checked_by?: string | null
          delivery_id: string
          id?: string
          note?: string | null
          payment_status?: string
          updated_at?: string
        }
        Update: {
          billing_ready?: boolean
          checked_at?: string | null
          checked_by?: string | null
          delivery_id?: string
          id?: string
          note?: string | null
          payment_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_billing_readiness_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: true
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_blockers: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_id: string
          description: string
          id: string
          owner_id: string
          resolved_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_id: string
          description: string
          id?: string
          owner_id: string
          resolved_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_id?: string
          description?: string
          id?: string
          owner_id?: string
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prod_blockers_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_deliveries: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          company_programme_id: string | null
          created_at: string
          created_by: string | null
          id: string
          offering_group: string | null
          order_id: string | null
          production_owner_id: string
          production_status: string
          sales_owner_id: string
          template_key: string
          title: string
          training_model: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          company_programme_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          offering_group?: string | null
          order_id?: string | null
          production_owner_id: string
          production_status?: string
          sales_owner_id: string
          template_key: string
          title: string
          training_model?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          company_programme_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          offering_group?: string | null
          order_id?: string | null
          production_owner_id?: string
          production_status?: string
          sales_owner_id?: string
          template_key?: string
          title?: string
          training_model?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_deliveries_company_programme_id_fkey"
            columns: ["company_programme_id"]
            isOneToOne: false
            referencedRelation: "prod_programme_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_deliveries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "crm_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_deliveries_template_key_fkey"
            columns: ["template_key"]
            isOneToOne: false
            referencedRelation: "prod_templates"
            referencedColumns: ["key"]
          },
        ]
      }
      prod_feedback: {
        Row: {
          comment: string | null
          created_at: string
          delivery_id: string
          id: string
          recorded_by: string | null
          score: number
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          delivery_id: string
          id?: string
          recorded_by?: string | null
          score: number
          session_id?: string | null
        }
        Update: {
          comment?: string | null
          created_at?: string
          delivery_id?: string
          id?: string
          recorded_by?: string | null
          score?: number
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prod_feedback_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_feedback_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_feedback_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_trainer_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      prod_message_drafts: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          audience: string
          body: string
          created_at: string
          created_by: string | null
          delivery_id: string
          id: string
          send_state: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          audience: string
          body: string
          created_at?: string
          created_by?: string | null
          delivery_id: string
          id?: string
          send_state?: string
          subject: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          audience?: string
          body?: string
          created_at?: string
          created_by?: string | null
          delivery_id?: string
          id?: string
          send_state?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_message_drafts_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_participants: {
        Row: {
          certificate_status: string
          completion_status: string
          created_at: string
          delivery_id: string
          email: string | null
          id: string
          name: string
          registration_id: string | null
          removed_at: string | null
          seat_id: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_status?: string
          completion_status?: string
          created_at?: string
          delivery_id: string
          email?: string | null
          id?: string
          name: string
          registration_id?: string | null
          removed_at?: string | null
          seat_id?: string | null
        }
        Update: {
          certificate_status?: string
          completion_status?: string
          created_at?: string
          delivery_id?: string
          email?: string | null
          id?: string
          name?: string
          registration_id?: string | null
          removed_at?: string | null
          seat_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prod_participants_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_programme_approvals: {
        Row: {
          event_revision: number
          id: string
          kind: string
          programme_version_id: string
          reason: string | null
          recorded_at: string
          recorded_by: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          event_revision: number
          id?: string
          kind: string
          programme_version_id: string
          reason?: string | null
          recorded_at?: string
          recorded_by: string
          snapshot: NonNullable<Json>
        }
        Update: {
          event_revision?: number
          id?: string
          kind?: string
          programme_version_id?: string
          reason?: string | null
          recorded_at?: string
          recorded_by?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "prod_programme_approvals_programme_version_id_fkey"
            columns: ["programme_version_id"]
            isOneToOne: false
            referencedRelation: "prod_programme_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_programme_versions: {
        Row: {
          capacity: NonNullable<Json>
          case_lead_id: string
          created_at: string
          created_by: string
          id: string
          production_owner_id: string
          programme: NonNullable<Json>
          promises: string
          resource_list_verified: boolean
          resource_plan: NonNullable<Json>
          responsible_trainer_id: string | null
          review_findings: NonNullable<Json>
          revision: number
          sales_owner_id: string
          source_version_id: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          capacity?: NonNullable<Json>
          case_lead_id: string
          created_at?: string
          created_by: string
          id?: string
          production_owner_id: string
          programme?: NonNullable<Json>
          promises?: string
          resource_list_verified?: boolean
          resource_plan?: NonNullable<Json>
          responsible_trainer_id?: string | null
          review_findings?: NonNullable<Json>
          revision: number
          sales_owner_id: string
          source_version_id?: string | null
          state?: string
        }
        Update: {
          capacity?: NonNullable<Json>
          case_lead_id?: string
          created_at?: string
          created_by?: string
          id?: string
          production_owner_id?: string
          programme?: NonNullable<Json>
          promises?: string
          resource_list_verified?: boolean
          resource_plan?: NonNullable<Json>
          responsible_trainer_id?: string | null
          review_findings?: NonNullable<Json>
          revision?: number
          sales_owner_id?: string
          source_version_id?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_programme_versions_case_lead_id_fkey"
            columns: ["case_lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_programme_versions_source_version_id_fkey"
            columns: ["source_version_id"]
            isOneToOne: false
            referencedRelation: "prod_programme_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_quality_issues: {
        Row: {
          closed_at: string | null
          corrective_action: string | null
          created_at: string
          created_by: string | null
          delivery_id: string
          description: string
          id: string
          owner_id: string
          session_id: string | null
          severity: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          corrective_action?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id: string
          description: string
          id?: string
          owner_id: string
          session_id?: string | null
          severity: string
        }
        Update: {
          closed_at?: string | null
          corrective_action?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id?: string
          description?: string
          id?: string
          owner_id?: string
          session_id?: string | null
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_quality_issues_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_quality_issues_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_quality_issues_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_trainer_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      prod_resource_bookings: {
        Row: {
          created_at: string
          id: string
          resource_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          resource_id: string
          session_id: string
        }
        Update: {
          created_at?: string
          id?: string
          resource_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_resource_bookings_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "prod_resources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_resource_bookings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_resource_bookings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_trainer_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      prod_resources: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
        }
        Relationships: []
      }
      prod_sessions: {
        Row: {
          created_at: string
          delivery_id: string
          delivery_mode: string
          ends_at: string
          id: string
          location: string | null
          offering_schedule_key: string | null
          programme_session_key: string | null
          provider_name: string | null
          region: string | null
          seq: number
          starts_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_id: string
          delivery_mode?: string
          ends_at: string
          id?: string
          location?: string | null
          offering_schedule_key?: string | null
          programme_session_key?: string | null
          provider_name?: string | null
          region?: string | null
          seq: number
          starts_at: string
          title: string
        }
        Update: {
          created_at?: string
          delivery_id?: string
          delivery_mode?: string
          ends_at?: string
          id?: string
          location?: string | null
          offering_schedule_key?: string | null
          programme_session_key?: string | null
          provider_name?: string | null
          region?: string | null
          seq?: number
          starts_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_sessions_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_tasks: {
        Row: {
          anchor: string
          blocks_start: boolean
          code: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          delivery_id: string
          due_at: string | null
          due_manual: boolean
          id: string
          manual: boolean
          offset_days: number
          owner_id: string | null
          owner_manual: boolean
          owner_role: string
          scope: string
          skip_reason: string | null
          skipped_at: string | null
          skipped_by: string | null
          started_at: string | null
          started_by: string | null
          template_task_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          anchor: string
          blocks_start: boolean
          code: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id: string
          due_at?: string | null
          due_manual?: boolean
          id?: string
          manual?: boolean
          offset_days: number
          owner_id?: string | null
          owner_manual?: boolean
          owner_role: string
          scope: string
          skip_reason?: string | null
          skipped_at?: string | null
          skipped_by?: string | null
          started_at?: string | null
          started_by?: string | null
          template_task_id?: string | null
          title: string
        }
        Update: {
          anchor?: string
          blocks_start?: boolean
          code?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          delivery_id?: string
          due_at?: string | null
          due_manual?: boolean
          id?: string
          manual?: boolean
          offset_days?: number
          owner_id?: string | null
          owner_manual?: boolean
          owner_role?: string
          scope?: string
          skip_reason?: string | null
          skipped_at?: string | null
          skipped_by?: string | null
          started_at?: string | null
          started_by?: string | null
          template_task_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_tasks_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "prod_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_tasks_template_task_id_fkey"
            columns: ["template_task_id"]
            isOneToOne: false
            referencedRelation: "prod_template_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      prod_template_tasks: {
        Row: {
          anchor: string
          blocks_start: boolean
          code: string
          id: string
          offset_days: number
          owner_role: string
          scope: string
          sort_order: number
          template_key: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          anchor: string
          blocks_start?: boolean
          code: string
          id?: string
          offset_days: number
          owner_role: string
          scope: string
          sort_order?: number
          template_key?: string | null
          title: string
        }
        Update: {
          anchor?: string
          blocks_start?: boolean
          code?: string
          id?: string
          offset_days?: number
          owner_role?: string
          scope?: string
          sort_order?: number
          template_key?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_template_tasks_template_key_fkey"
            columns: ["template_key"]
            isOneToOne: false
            referencedRelation: "prod_templates"
            referencedColumns: ["key"]
          },
        ]
      }
      prod_templates: {
        Row: {
          created_at: string
          description: string
          key: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          key: string
          name: string
        }
        Update: {
          created_at?: string
          description?: string
          key?: string
          name?: string
        }
        Relationships: []
      }
      prod_trainer_bookings: {
        Row: {
          created_at: string
          id: string
          session_id: string
          status: string
          trainer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          session_id: string
          status?: string
          trainer_id: string
        }
        Update: {
          created_at?: string
          id?: string
          session_id?: string
          status?: string
          trainer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_trainer_bookings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prod_trainer_bookings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "prod_trainer_sessions"
            referencedColumns: ["session_id"]
          },
        ]
      }
      prod_training_resources: {
        Row: {
          added_by: string | null
          all_sessions: boolean
          case_lead_id: string
          created_at: string
          id: string
          kind: string
          label: string
          note: string | null
          session_note: string | null
          trainer_ref: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          all_sessions?: boolean
          case_lead_id: string
          created_at?: string
          id?: string
          kind: string
          label: string
          note?: string | null
          session_note?: string | null
          trainer_ref?: string | null
          updated_at?: string
        }
        Update: {
          added_by?: string | null
          all_sessions?: boolean
          case_lead_id?: string
          created_at?: string
          id?: string
          kind?: string
          label?: string
          note?: string | null
          session_note?: string | null
          trainer_ref?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prod_training_resources_case_lead_id_fkey"
            columns: ["case_lead_id"]
            isOneToOne: false
            referencedRelation: "booking_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      public_ai_usage: {
        Row: {
          bucket_key: string
          request_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          request_count?: number
          window_start: string
        }
        Update: {
          bucket_key?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      staff_profiles: {
        Row: {
          avatar: string | null
          avatar_style: string | null
          chat_read_at: string | null
          display_name: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar?: string | null
          avatar_style?: string | null
          chat_read_at?: string | null
          display_name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar?: string | null
          avatar_style?: string | null
          chat_read_at?: string | null
          display_name?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      training_cards: {
        Row: {
          category_id: string
          created_at: string
          cta_type: Database["public"]["Enums"]["cta_type"]
          cta_url: string | null
          id: string
          image_url: string | null
          ingress: string
          published: boolean
          read_more_url: string | null
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          cta_type?: Database["public"]["Enums"]["cta_type"]
          cta_url?: string | null
          id?: string
          image_url?: string | null
          ingress?: string
          published?: boolean
          read_more_url?: string | null
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          category_id?: string
          created_at?: string
          cta_type?: Database["public"]["Enums"]["cta_type"]
          cta_url?: string | null
          id?: string
          image_url?: string | null
          ingress?: string
          published?: boolean
          read_more_url?: string | null
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_cards_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "card_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      ws_chat_messages: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          id?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
    }
    Views: {
      prod_trainer_sessions: {
        Row: {
          booking_status: string | null
          company_name: string | null
          delivery_title: string | null
          ends_at: string | null
          location: string | null
          seq: number | null
          session_id: string | null
          session_title: string | null
          starts_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      ai_talent_participants: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          user_id: string
        }[]
      }
      ai_talent_role: { Args: { _user_id: string }; Returns: string }
      cat_active_seats: { Args: { _offering: string }; Returns: number }
      cat_add_participant: {
        Args: { p_email: string; p_name: string; p_registration_id: string }
        Returns: string
      }
      cat_catalog_group_details: {
        Args: { p_offering: string; p_preview?: boolean }
        Returns: Json
      }
      cat_confirm_registration: {
        Args: { p_registration_id: string }
        Returns: number
      }
      cat_create_source_group: {
        Args: { p_config: Json; p_source: Json }
        Returns: string
      }
      cat_decide_go: {
        Args: { p_go: boolean; p_offering: string; p_reason: string }
        Returns: string
      }
      cat_evaluate_go: { Args: { p_offering: string }; Returns: string }
      cat_group_key: { Args: { _offering: string }; Returns: string }
      cat_group_status: { Args: { p_offering: string }; Returns: Json }
      cat_insert_party: { Args: { kind: string; p: Json }; Returns: string }
      cat_list_save: {
        Args: { p_fields: Json; p_id: string; p_list: string }
        Returns: string
      }
      cat_offer_from_waitlist: {
        Args: { p_offering_id: string }
        Returns: string
      }
      cat_product_apply: {
        Args: {
          p: Json
          r: Omit<
            Database["public"]["Tables"]["cat_products"]["Row"],
            Database["public"]["Tables"]["cat_products"]["ComputedFields"]
          >
        }
        Returns: {
          approved_code: string | null
          archived_at: string | null
          archived_by: string | null
          category_id: string | null
          copied_from_id: string | null
          created_at: string
          delivery_mode: string | null
          delivery_type: string | null
          description: string
          duration_text: string | null
          focus_area_id: string | null
          id: string
          invoicer: string | null
          listing_kind: string
          name: string
          netvisor_product_code: string | null
          price_text: string | null
          pricing_estimate: Json | null
          product_code: string | null
          production_model: string | null
          production_owner_id: string
          public_path: string | null
          published_at: string | null
          published_by: string | null
          review_interval_months: number
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sales_owner_id: string
          service_key: string
          slug: string
          status: string
          target_group: string | null
          template_key: string | null
          training_card_id: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "cat_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cat_product_archive: { Args: { p_id: string }; Returns: undefined }
      cat_product_assign_code: {
        Args: {
          p_actor: string
          p_code: string
          p_expected: string
          p_product: string
        }
        Returns: string
      }
      cat_product_copy: {
        Args: { p_id: string; p_new_id: string }
        Returns: string
      }
      cat_product_create: {
        Args: { p_fields: Json; p_id: string }
        Returns: string
      }
      cat_product_delete_draft: { Args: { p_id: string }; Returns: undefined }
      cat_product_free_slug: {
        Args: { p_id: string; p_name: string }
        Returns: string
      }
      cat_product_mark_reviewed: {
        Args: { p_id: string; p_note?: string }
        Returns: string
      }
      cat_product_offer_history: { Args: { p_product: string }; Returns: Json }
      cat_product_restore: { Args: { p_id: string }; Returns: undefined }
      cat_product_update: {
        Args: { p_expected_updated_at: string; p_fields: Json; p_id: string }
        Returns: string
      }
      cat_program_form: { Args: { p_offering: string }; Returns: Json }
      cat_program_form_config: { Args: { p_slug: string }; Returns: Json }
      cat_program_form_config_v2: { Args: { p_slug: string }; Returns: Json }
      cat_public_catalog: { Args: { p_slug: string }; Returns: Json }
      cat_public_slugs: {
        Args: Record<PropertyKey, never>
        Returns: {
          description: string
          name: string
          slug: string
        }[]
      }
      cat_register: {
        Args: {
          p_billing: Json
          p_buyer: Json
          p_marketing_consent: boolean
          p_offering_id: string
          p_participants: Json
          p_payer: Json
          p_privacy_version: string
          p_seats: number
          p_terms_accepted: boolean
        }
        Returns: Json
      }
      cat_register_program: {
        Args: { p_form: Json; p_offering: string }
        Returns: Json
      }
      cat_release_seat: { Args: { p_seat_id: string }; Returns: undefined }
      cat_sync_schedule: { Args: { p_offering: string }; Returns: number }
      cat_valid_business_id: { Args: { p: string }; Returns: boolean }
      cat_valid_party: {
        Args: { need_org: boolean; p: Json }
        Returns: boolean
      }
      cat_validate_pricing: { Args: { p: Json }; Returns: Json }
      company_assign_trainer: {
        Args: { p_id: string; p_trainer: string }
        Returns: string
      }
      company_attach_order: {
        Args: { p_id: string; p_order: string; p_template: string }
        Returns: string
      }
      company_book_co_trainer: {
        Args: { p_case: string; p_trainer: string }
        Returns: undefined
      }
      company_book_responsible_trainer: {
        Args: { p_id: string }
        Returns: undefined
      }
      company_capacity_approve: { Args: { p_id: string }; Returns: undefined }
      company_capacity_defects: { Args: { p: Json }; Returns: string[] }
      company_capacity_save: {
        Args: { p_capacity: Json; p_id: string }
        Returns: string
      }
      company_carry_deferred_handoff: {
        Args: {
          p_new: string
          p_note: string
          p_old: string
          p_revision: number
        }
        Returns: undefined
      }
      company_event: {
        Args: { p_id: string; p_kind: string; p_reason?: string }
        Returns: undefined
      }
      company_handoff_respond: {
        Args: {
          p_accept: boolean
          p_id: string
          p_order: string
          p_reason?: string
        }
        Returns: undefined
      }
      company_handoff_submit: {
        Args: { p_id: string; p_order: string }
        Returns: undefined
      }
      company_handoff_submit_deferred: {
        Args: { p_id: string; p_order: string; p_reason: string }
        Returns: undefined
      }
      company_handoff_to_production: {
        Args: {
          p_id: string
          p_message?: string
          p_order: string
          p_template: string
        }
        Returns: undefined
      }
      company_is_owner: { Args: { p_table: unknown }; Returns: boolean }
      company_latest: {
        Args: { p_id: string }
        Returns: {
          capacity: NonNullable<Json>
          case_lead_id: string
          created_at: string
          created_by: string
          id: string
          production_owner_id: string
          programme: NonNullable<Json>
          promises: string
          resource_list_verified: boolean
          resource_plan: NonNullable<Json>
          responsible_trainer_id: string | null
          review_findings: NonNullable<Json>
          revision: number
          sales_owner_id: string
          source_version_id: string | null
          state: string
        }
        SetofOptions: {
          from: "*"
          to: "prod_programme_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      company_my_trainer_programmes: {
        Args: Record<PropertyKey, never>
        Returns: {
          capacity_approved: boolean
          ends_at: string
          id: string
          revision: number
          starts_at: string
          state: string
        }[]
      }
      company_my_trainer_programmes_with_company: {
        Args: Record<PropertyKey, never>
        Returns: {
          capacity_approved: boolean
          company_name: string
          ends_at: string
          id: string
          revision: number
          starts_at: string
          state: string
        }[]
      }
      company_programme_approve: {
        Args: { p_id: string; p_review_note: string }
        Returns: undefined
      }
      company_programme_defects: { Args: { p_id: string }; Returns: string[] }
      company_programme_read: { Args: { p_id: string }; Returns: Json }
      company_programme_save: {
        Args: {
          p_capacity: Json
          p_case: string
          p_expected: string
          p_programme: Json
          p_receiver: string
          p_resource_verified: boolean
          p_resources: Json
          p_source?: string
          p_trainer: string
        }
        Returns: string
      }
      company_ready: {
        Args: { p_id: string; p_require_acceptance?: boolean }
        Returns: Json
      }
      company_require: {
        Args: { p_id: string; p_mode?: string }
        Returns: {
          capacity: NonNullable<Json>
          case_lead_id: string
          created_at: string
          created_by: string
          id: string
          production_owner_id: string
          programme: NonNullable<Json>
          promises: string
          resource_list_verified: boolean
          resource_plan: NonNullable<Json>
          responsible_trainer_id: string | null
          review_findings: NonNullable<Json>
          revision: number
          sales_owner_id: string
          source_version_id: string | null
          state: string
        }
        SetofOptions: {
          from: "*"
          to: "prod_programme_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      company_resource_defects: { Args: { p_id: string }; Returns: string[] }
      company_resource_remove: {
        Args: { p_resource: string }
        Returns: undefined
      }
      company_resource_save: {
        Args: {
          p_all: boolean
          p_case: string
          p_kind: string
          p_label: string
          p_note: string
          p_resource: string
          p_sessions: string
        }
        Returns: string
      }
      company_session_defects: {
        Args: { p_programme: Json }
        Returns: string[]
      }
      company_sessions_save: {
        Args: { p_id: string; p_sessions: Json }
        Returns: string
      }
      company_sync_sessions: { Args: { p_id: string }; Returns: undefined }
      company_take_responsibility: {
        Args: { p_case: string; p_side: string }
        Returns: undefined
      }
      company_team_case: { Args: { p_case: string }; Returns: string }
      company_trainer_add: {
        Args: { p_case: string; p_role: string; p_trainer: string }
        Returns: string
      }
      company_trainer_label: { Args: { p_trainer: string }; Returns: string }
      company_trainer_promote: { Args: { p_resource: string }; Returns: string }
      company_trainer_remove: {
        Args: { p_resource: string }
        Returns: undefined
      }
      company_trainer_set_role: {
        Args: { p_resource: string; p_role: string }
        Returns: undefined
      }
      crm_ai_import_consume: { Args: { p_user: string }; Returns: boolean }
      crm_approve_offer_checked: {
        Args: { p_draft: Json; p_expected: number; p_version: string }
        Returns: Json
      }
      crm_confirm_company_order:
        | {
            Args: {
              p_amount: number
              p_approval_method: string
              p_approval_note: string
              p_content: string
              p_ends_on: string
              p_idempotency_key: string
              p_lead_id: string
              p_offer_id: string
              p_payment_terms: string
              p_starts_on: string
              p_terms: string
              p_vat_basis: string
            }
            Returns: string
          }
        | {
            Args: {
              p_amount: number
              p_approval_method: string
              p_approval_note: string
              p_billing_installments: Json
              p_billing_mode: string
              p_change_accepted: boolean
              p_change_method: string
              p_change_reference: string
              p_content: string
              p_ends_on: string
              p_expected_contact_id: string
              p_expected_organization_id: string
              p_idempotency_key: string
              p_lead_id: string
              p_lines: Json
              p_offer_id: string
              p_payment_terms: string
              p_source_version_id: string
              p_starts_on: string
              p_terms: string
              p_vat_basis: string
              p_vat_rate: number
              p_vat_reason: string
            }
            Returns: string
          }
      crm_confirm_order: {
        Args: { p_idempotency_key: string; p_version_id: string }
        Returns: string
      }
      crm_contact_import_apply: {
        Args: { p_batch_id: string; p_decisions: Json }
        Returns: Json
      }
      crm_contact_import_stage: {
        Args: { p_file_hash: string; p_file_name: string; p_rows: Json }
        Returns: Json
      }
      crm_contract_diff: {
        Args: { p_after: Json; p_before: Json }
        Returns: Json
      }
      crm_contract_lines: { Args: { p: Json }; Returns: Json }
      crm_contract_text: { Args: { p: string }; Returns: string }
      crm_copy_offer: {
        Args: { p_lead: string; p_offer: string }
        Returns: string
      }
      crm_create_contact: {
        Args: { p: Json; p_op_key: string; p_organization_id: string }
        Returns: Json
      }
      crm_create_customer_sales_work: {
        Args: {
          p_contact_id: string
          p_deal_value: number
          p_op_key: string
          p_organization_id: string
          p_owner_id: string
          p_service_key: string
          p_title: string
        }
        Returns: string
      }
      crm_create_organization: {
        Args: {
          p_business_id: string
          p_contact: Json
          p_name: string
          p_op_key: string
          p_owner_id: string
        }
        Returns: Json
      }
      crm_create_organization_billing: {
        Args: {
          p_business_id: string
          p_contact: Json
          p_einvoice_address: string
          p_einvoice_operator: string
          p_name: string
          p_op_key: string
          p_owner_id: string
        }
        Returns: Json
      }
      crm_create_sales_work: {
        Args: {
          p_contact_name: string
          p_deal_value: number
          p_email: string
          p_op_key: string
          p_organization: string
          p_owner_id: string
          p_phone: string
          p_service_key: string
          p_title: string
        }
        Returns: string
      }
      crm_customer_task_actor: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      crm_customer_task_create: {
        Args: {
          p_due_at: string
          p_lead_id?: string
          p_op_key: string
          p_organization_id: string
          p_owner_id: string
          p_title: string
        }
        Returns: string
      }
      crm_customer_task_delete: { Args: { p_id: string }; Returns: undefined }
      crm_customer_task_seen: { Args: { p_id: string }; Returns: undefined }
      crm_customer_task_set_done: {
        Args: { p_done: boolean; p_id: string }
        Returns: string
      }
      crm_customer_task_update: {
        Args: {
          p_due_at: string
          p_id: string
          p_owner_id: string
          p_title: string
          p_updated_at: string
        }
        Returns: string
      }
      crm_file_add: {
        Args: {
          p_category: string
          p_delivery: string
          p_id: string
          p_lead: string
          p_name: string
          p_organization: string
          p_path: string
        }
        Returns: string
      }
      crm_file_parent: {
        Args: { p_delivery: string; p_lead: string; p_organization: string }
        Returns: string
      }
      crm_file_remove: { Args: { p_id: string }; Returns: string }
      crm_file_update: {
        Args: {
          p_category: string
          p_delivery: string
          p_id: string
          p_lead: string
          p_name: string
        }
        Returns: undefined
      }
      crm_find_organization_candidates: {
        Args: { p_query: string }
        Returns: {
          business_id: string
          id: string
          match: string
          name: string
        }[]
      }
      crm_framework_delete_draft: { Args: { p_id: string }; Returns: undefined }
      crm_framework_from_offer: { Args: { p_version: string }; Returns: string }
      crm_framework_new_prices: {
        Args: { p_id: string; p_lines: Json; p_valid_from: string }
        Returns: number
      }
      crm_framework_order: {
        Args: { p: Json; p_framework: string; p_op_key: string }
        Returns: Json
      }
      crm_framework_save: {
        Args: { p: Json; p_expected?: string; p_id: string }
        Returns: string
      }
      crm_framework_set_status: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      crm_framework_staff: { Args: Record<PropertyKey, never>; Returns: string }
      crm_framework_write_prices: {
        Args: {
          p_framework: string
          p_lines: Json
          p_valid_from: string
          p_version: number
        }
        Returns: undefined
      }
      crm_import_apply: {
        Args: { p_batch_id: string; p_decisions: Json }
        Returns: Json
      }
      crm_import_batch_start: {
        Args: { p_file_hash: string; p_file_name: string; p_rows: Json }
        Returns: Json
      }
      crm_import_offer: { Args: { p: Json; p_op_key: string }; Returns: Json }
      crm_import_offer_with_sources: {
        Args: { p: Json; p_call?: Json; p_op_key: string; p_sources: Json }
        Returns: Json
      }
      crm_import_staff: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          email: string
          user_id: string
        }[]
      }
      crm_insert_contact_core: {
        Args: { p: Json; p_org: string }
        Returns: string
      }
      crm_installment_invoice_info: {
        Args: { p_installment: string }
        Returns: Json
      }
      crm_legacy_project_link_lead: {
        Args: { p_lead_id: string; p_project_id: string }
        Returns: undefined
      }
      crm_legacy_project_verify: {
        Args: {
          p_billing_state: string
          p_contract_value: number
          p_ended_on: string
          p_path: string
          p_project_id: string
          p_started_on: string
          p_status: string
        }
        Returns: undefined
      }
      crm_link_lead_customer: {
        Args: {
          p_contact_id: string
          p_expected_contact_id: string
          p_expected_organization_id: string
          p_lead_id: string
          p_new_business_id: string
          p_new_contact_email: string
          p_new_contact_name: string
          p_new_contact_phone: string
          p_new_organization_name: string
          p_op_key: string
          p_organization_id: string
        }
        Returns: Json
      }
      crm_netvisor_begin: {
        Args: {
          p_actor: string
          p_environment: string
          p_expected_version: number
          p_hash: string
          p_installment: string
          p_organisation: string
          p_snapshot: Json
        }
        Returns: Json
      }
      crm_netvisor_customer_begin: {
        Args: {
          p_actor: string
          p_environment: string
          p_hash: string
          p_organisation: string
          p_organization: string
          p_snapshot: Json
        }
        Returns: string
      }
      crm_netvisor_customer_finish: {
        Args: {
          p_actor: string
          p_code: string
          p_error: string
          p_id: string
          p_key: string
          p_outcome: string
        }
        Returns: string
      }
      crm_netvisor_finish: {
        Args: {
          p_actor: string
          p_error: string
          p_key: string
          p_number: string
          p_outcome: string
          p_transfer: string
        }
        Returns: string
      }
      crm_netvisor_product_begin: {
        Args: {
          p_actor: string
          p_environment: string
          p_hash: string
          p_organisation: string
          p_product: string
          p_snapshot: Json
        }
        Returns: string
      }
      crm_netvisor_product_finish: {
        Args: {
          p_actor: string
          p_error: string
          p_id: string
          p_key: string
          p_outcome: string
        }
        Returns: string
      }
      crm_netvisor_production_open: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      crm_netvisor_reference: { Args: { p_base: number }; Returns: string }
      crm_netvisor_target_pair: {
        Args: { p_environment: string; p_organisation: string }
        Returns: boolean
      }
      crm_normalize_business_id: { Args: { p: string }; Returns: string }
      crm_offer_change_version: {
        Args: { p_expected: number; p_op_key: string; p_version: string }
        Returns: Json
      }
      crm_offer_create_product_draft: {
        Args: { p_name: string; p_offer: string }
        Returns: string
      }
      crm_offer_delete_draft: { Args: { p_offer: string }; Returns: undefined }
      crm_offer_product_require: {
        Args: { p_offer: string }
        Returns: {
          amount: number
          copied_from_offer_id: string | null
          created_at: string
          created_by: string | null
          expected_close: string
          id: string
          lead_id: string
          probability: number
          product_id: string | null
          status: string
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "crm_offers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      crm_offer_require_free: {
        Args: { p_offer: string }
        Returns: {
          amount: number
          copied_from_offer_id: string | null
          created_at: string
          created_by: string | null
          expected_close: string
          id: string
          lead_id: string
          probability: number
          product_id: string | null
          status: string
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "crm_offers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      crm_offer_set_product: {
        Args: { p_offer: string; p_product: string }
        Returns: undefined
      }
      crm_offer_validate_draft_billing: {
        Args: { p: Json; p_total: number }
        Returns: undefined
      }
      crm_offer_withdraw: {
        Args: { p_offer: string; p_restore?: boolean }
        Returns: undefined
      }
      crm_one_line: { Args: { t: string }; Returns: string }
      crm_order_line_set_type: {
        Args: { p_line: string; p_type: string }
        Returns: undefined
      }
      crm_organization_set_size: {
        Args: { p_id: string; p_size: string }
        Returns: undefined
      }
      crm_project_import_apply: {
        Args: { p_batch_id: string; p_decisions: Json }
        Returns: Json
      }
      crm_project_import_stage: {
        Args: {
          p_batch_kind: string
          p_file_hash: string
          p_file_name: string
          p_rows: Json
        }
        Returns: Json
      }
      crm_read_billing_plan: { Args: { p_order_id: string }; Returns: Json }
      crm_sales_work_delete: { Args: { p_lead: string }; Returns: undefined }
      crm_sales_work_update_basics: {
        Args: {
          p_contact_name: string
          p_email: string
          p_lead: string
          p_organization: string
          p_phone: string
        }
        Returns: undefined
      }
      crm_save_billing_plan: {
        Args: {
          p_expected_version: number
          p_installments: Json
          p_mode: string
          p_op_key: string
          p_order_id: string
        }
        Returns: Json
      }
      crm_save_offer_draft: {
        Args: {
          p_contract: Json
          p_details: Json
          p_expected: number
          p_op_key: string
          p_version: string
        }
        Returns: Json
      }
      crm_set_installment_billing: {
        Args: {
          p_expected_version: number
          p_installment_id: string
          p_invoice_date: string
          p_invoice_number: string
          p_op_key: string
          p_reason: string
          p_status: string
        }
        Returns: Json
      }
      crm_set_installment_payment: {
        Args: {
          p_expected_version: number
          p_installment_id: string
          p_op_key: string
          p_status: string
        }
        Returns: Json
      }
      crm_set_severa_number: {
        Args: { p_lead: string; p_number: string }
        Returns: undefined
      }
      crm_unit_archive: {
        Args: { p_archive: boolean; p_id: string }
        Returns: undefined
      }
      crm_unit_delete: { Args: { p_id: string }; Returns: undefined }
      crm_unit_save: {
        Args: {
          p: Json
          p_expected_updated_at: string
          p_id: string
          p_organization_id: string
        }
        Returns: string
      }
      crm_update_contact: {
        Args: { p: Json; p_contact_id: string; p_expected_updated_at: string }
        Returns: Json
      }
      crm_update_organization: {
        Args: {
          p_business_id: string
          p_expected_updated_at: string
          p_id: string
          p_name: string
          p_owner_id: string
        }
        Returns: Json
      }
      crm_update_organization_billing: {
        Args: {
          p_business_id: string
          p_einvoice_address: string
          p_einvoice_operator: string
          p_expected_updated_at: string
          p_id: string
          p_name: string
          p_owner_id: string
        }
        Returns: Json
      }
      crm_vat_rates_save: {
        Args: { p_actor: string; p_apply: boolean; p_found: Json }
        Returns: Json
      }
      crm_verify_contact: {
        Args: { p_contact_id: string; p_expected_updated_at: string }
        Returns: Json
      }
      crm_void_installment_invoice: {
        Args: {
          p_expected_version: number
          p_installment_id: string
          p_op_key: string
          p_reason: string
        }
        Returns: Json
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      dispatch_crm_emails: {
        Args: { callback_url: string; publishable_key: string }
        Returns: undefined
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      exp_affiliation_confirm: {
        Args: {
          p_authority: string
          p_confirmed: boolean
          p_id: string
          p_note: string
        }
        Returns: undefined
      }
      exp_affiliation_remove: { Args: { p_id: string }; Returns: undefined }
      exp_affiliation_save: { Args: { p: Json }; Returns: string }
      exp_approval_record: { Args: { p: Json }; Returns: string }
      exp_approval_revoke: {
        Args: { p_id: string; p_reason: string }
        Returns: undefined
      }
      exp_approve_conflict: {
        Args: { p_id: string; p_reason: string }
        Returns: string
      }
      exp_assignment_set_orgs: {
        Args: { p_billing: string; p_id: string; p_performing: string }
        Returns: undefined
      }
      exp_cancel_assignment: {
        Args: { p_id: string; p_reason: string }
        Returns: undefined
      }
      exp_card_save: { Args: { p: Json }; Returns: string }
      exp_contract_save: { Args: { p: Json }; Returns: string }
      exp_customer_approval_needed: {
        Args: { p_contract: string; p_role: string; p_version: string }
        Returns: boolean
      }
      exp_day: { Args: { k: string; p: Json }; Returns: string }
      exp_evaluate: {
        Args: { p_exclude: string; p_expert: string; p_session: string }
        Returns: Json
      }
      exp_evidence_delete: {
        Args: { p_expert: string; p_id: string; p_source: string }
        Returns: string
      }
      exp_evidence_write: {
        Args: { p: Json; p_expert: string; p_source: string }
        Returns: string
      }
      exp_file_listed: { Args: { p_name: string }; Returns: boolean }
      exp_final_status: {
        Args: {
          p_contract: string
          p_expert: string
          p_role: string
          p_version: string
        }
        Returns: string
      }
      exp_final_status_raw: {
        Args: {
          p_contract: string
          p_expert: string
          p_role: string
          p_version: string
        }
        Returns: string
      }
      exp_in_use: { Args: { p_id: string; p_user: string }; Returns: boolean }
      exp_industry_list: { Args: { cur: string[]; p: Json }; Returns: string[] }
      exp_invite_accept: { Args: { p_token: string }; Returns: string }
      exp_is_own_expert: {
        Args: { _expert: string; _user: string }
        Returns: boolean
      }
      exp_judgment_remove: {
        Args: { p_expert: string; p_requirement: string }
        Returns: undefined
      }
      exp_judgment_save: {
        Args: {
          p_decision: string
          p_evidence: string[]
          p_expert: string
          p_reason: string
          p_requirement: string
        }
        Returns: undefined
      }
      exp_list: {
        Args: { k: string; maxitems: number; p: Json }
        Returns: string[]
      }
      exp_log: {
        Args: {
          p_action: string
          p_assignment: string
          p_details: Json
          p_reason: string
        }
        Returns: undefined
      }
      exp_my_assignments: {
        Args: Record<PropertyKey, never>
        Returns: {
          assignment_id: string
          delivery_mode: string
          delivery_title: string
          ends_at: string
          location: string
          needs_response: boolean
          session_title: string
          starts_at: string
          status: string
        }[]
      }
      exp_my_session_participants: {
        Args: { p_session: string }
        Returns: Json
      }
      exp_org_agreement_remove: { Args: { p_id: string }; Returns: undefined }
      exp_org_agreement_save: { Args: { p: Json }; Returns: string }
      exp_org_partner_save: { Args: { p: Json }; Returns: Json }
      exp_org_reference_remove: { Args: { p_id: string }; Returns: undefined }
      exp_org_reference_save: { Args: { p: Json }; Returns: string }
      exp_org_reference_verify: {
        Args: { p_id: string; p_note: string; p_state: string }
        Returns: undefined
      }
      exp_portal_affiliations: { Args: { p_expert: string }; Returns: Json }
      exp_portal_approvals: { Args: { p_expert: string }; Returns: Json }
      exp_portal_availability_add: {
        Args: {
          p_ends: string
          p_kind: string
          p_note: string
          p_starts: string
        }
        Returns: string
      }
      exp_portal_availability_remove: {
        Args: { p_id: string }
        Returns: undefined
      }
      exp_portal_evidence: { Args: { p_expert: string }; Returns: Json }
      exp_portal_evidence_remove: { Args: { p_id: string }; Returns: string }
      exp_portal_evidence_save: { Args: { p: Json }; Returns: string }
      exp_portal_me: { Args: Record<PropertyKey, never>; Returns: Json }
      exp_portal_owns_path: { Args: { p_name: string }; Returns: boolean }
      exp_portal_row: {
        Args: Record<PropertyKey, never>
        Returns: {
          audiences: string | null
          capacity_note: string | null
          consent_at: string | null
          created_at: string
          created_by: string | null
          delivery_modes: string[]
          email: string | null
          experience: string | null
          id: string
          industries: string | null
          industry_tags: string[]
          kind: string
          languages: string[]
          name: string
          open_to_work: boolean
          organization: string | null
          phone: string | null
          portal_user_id: string | null
          profile_confirmed_at: string | null
          qualifications: string | null
          recheck_fields: string[]
          recheck_since: string | null
          region: string
          remote_ok: boolean
          review_by: string | null
          review_changed_at: string | null
          review_note: string | null
          review_state: string
          source: string
          specialties: string | null
          status: string
          submitted_at: string | null
          updated_at: string
          user_id: string | null
          verification_note: string | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exp_experts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      exp_portal_save_profile: { Args: { p: Json }; Returns: undefined }
      exp_portal_save_skills: { Args: { p: Json }; Returns: string[] }
      exp_portal_start: { Args: { p_name: string }; Returns: string }
      exp_portal_submit: { Args: { p_consent: boolean }; Returns: undefined }
      exp_req_template_archive: {
        Args: { p_archived: boolean; p_id: string }
        Returns: undefined
      }
      exp_req_template_save: { Args: { p: Json }; Returns: string }
      exp_request_assignment: {
        Args: { p_expert: string; p_note?: string; p_session: string }
        Returns: string
      }
      exp_requirement_remove: { Args: { p_id: string }; Returns: undefined }
      exp_requirement_save: { Args: { p: Json }; Returns: string }
      exp_respond_assignment: {
        Args: { p_accept: boolean; p_id: string; p_note?: string }
        Returns: string
      }
      exp_role_list: { Args: { p: Json }; Returns: string[] }
      exp_rule_ok: { Args: { cat: string; r: Json }; Returns: boolean }
      exp_set_skills: { Args: { p: Json; p_expert: string }; Returns: boolean }
      exp_staff_delete: { Args: { p_id: string }; Returns: undefined }
      exp_staff_evidence_remove: { Args: { p_id: string }; Returns: string }
      exp_staff_evidence_save: {
        Args: { p: Json; p_expert: string }
        Returns: string
      }
      exp_staff_evidence_verify: {
        Args: { p_id: string; p_note: string; p_state: string }
        Returns: undefined
      }
      exp_staff_invite: { Args: { p_id: string }; Returns: string }
      exp_staff_invite_revoke: { Args: { p_id: string }; Returns: undefined }
      exp_staff_only: { Args: Record<PropertyKey, never>; Returns: undefined }
      exp_staff_review: {
        Args: {
          p_action: string
          p_id: string
          p_note: string
          p_updated_at: string
        }
        Returns: string
      }
      exp_staff_row: {
        Args: { p_id: string; p_updated_at: string }
        Returns: {
          audiences: string | null
          capacity_note: string | null
          consent_at: string | null
          created_at: string
          created_by: string | null
          delivery_modes: string[]
          email: string | null
          experience: string | null
          id: string
          industries: string | null
          industry_tags: string[]
          kind: string
          languages: string[]
          name: string
          open_to_work: boolean
          organization: string | null
          phone: string | null
          portal_user_id: string | null
          profile_confirmed_at: string | null
          qualifications: string | null
          recheck_fields: string[]
          recheck_since: string | null
          region: string
          remote_ok: boolean
          review_by: string | null
          review_changed_at: string | null
          review_note: string | null
          review_state: string
          source: string
          specialties: string | null
          status: string
          submitted_at: string | null
          updated_at: string
          user_id: string | null
          verification_note: string | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exp_experts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      exp_staff_save: {
        Args: { p: Json; p_id: string; p_updated_at: string }
        Returns: undefined
      }
      exp_staff_set_status: {
        Args: { p_id: string; p_status: string; p_updated_at: string }
        Returns: undefined
      }
      exp_staff_verify: {
        Args: { p_id: string; p_note: string; p_updated_at: string }
        Returns: undefined
      }
      exp_text: {
        Args: { k: string; maxlen: number; p: Json }
        Returns: string
      }
      exp_try_confirm: { Args: { p_id: string }; Returns: string }
      exp_update_trainer: {
        Args: {
          p_email: string
          p_id: string
          p_kind: string
          p_name: string
          p_phone: string
          p_region: string
          p_remote_ok: boolean
          p_status: string
          p_updated_at: string
        }
        Returns: {
          audiences: string | null
          capacity_note: string | null
          consent_at: string | null
          created_at: string
          created_by: string | null
          delivery_modes: string[]
          email: string | null
          experience: string | null
          id: string
          industries: string | null
          industry_tags: string[]
          kind: string
          languages: string[]
          name: string
          open_to_work: boolean
          organization: string | null
          phone: string | null
          portal_user_id: string | null
          profile_confirmed_at: string | null
          qualifications: string | null
          recheck_fields: string[]
          recheck_since: string | null
          region: string
          remote_ok: boolean
          review_by: string | null
          review_changed_at: string | null
          review_note: string | null
          review_state: string
          source: string
          specialties: string | null
          status: string
          submitted_at: string | null
          updated_at: string
          user_id: string | null
          verification_note: string | null
          verified_at: string | null
          verified_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "exp_experts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      exp_version_draft: { Args: { p_card: string }; Returns: string }
      exp_version_publish: {
        Args: { p_valid_from: string; p_version: string }
        Returns: undefined
      }
      exp_version_save: {
        Args: { p: Json; p_version: string }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_ai_talent_admin: { Args: { _user_id: string }; Returns: boolean }
      is_editor_or_admin: { Args: { _user_id: string }; Returns: boolean }
      mkt_ai_consume: { Args: { p_user: string }; Returns: boolean }
      mkt_audience_contact_save: {
        Args: {
          p_audiences: string[]
          p_email: string
          p_first_name: string
          p_id: string
          p_last_name: string
          p_organization: string
          p_phone: string
        }
        Returns: string
      }
      mkt_audience_contact_status: {
        Args: { p_id: string; p_note: string; p_status: string }
        Returns: undefined
      }
      mkt_audience_import: {
        Args: { p_actor: string; p_batch: string }
        Returns: Json
      }
      mkt_audience_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          audience_id: string
          confirmed: number
          description: string
          key: string
          name: string
          opted_out: number
          sort: number
          total: number
          unverified: number
        }[]
      }
      mkt_save_draft: {
        Args: {
          p_audience: string
          p_body: string
          p_checks: Json
          p_kind: string
          p_op: string
          p_service: string
          p_title: string
          p_topic: string
        }
        Returns: string
      }
      mkt_save_review: {
        Args: {
          p_days: number
          p_figures: Json
          p_op: string
          p_result: Json
          p_service: string
        }
        Returns: string
      }
      mkt_set_draft_status: {
        Args: { p_id: string; p_status: string; p_updated_at: string }
        Returns: string
      }
      mkt_update_draft: {
        Args: {
          p_body: string
          p_id: string
          p_title: string
          p_updated_at: string
        }
        Returns: string
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      mt_can_case: { Args: { p_lead: string }; Returns: boolean }
      pks_adviser_consume: {
        Args: {
          _global_limit: number
          _visitor: string
          _visitor_limit: number
        }
        Returns: boolean
      }
      prod_actual_undo: { Args: { p_session: string }; Returns: undefined }
      prod_attendance_summary: {
        Args: { p_delivery: string }
        Returns: {
          hours: number
          name: string
          participant_id: string
          sessions_attended: number
          sessions_total: number
          sessions_unrecorded: number
        }[]
      }
      prod_blocker_remove: { Args: { p_blocker: string }; Returns: undefined }
      prod_create_delivery: {
        Args: {
          p_order_id: string
          p_production_owner?: string
          p_template_key: string
        }
        Returns: string
      }
      prod_create_group_delivery: {
        Args: { p_offering: string; p_production_owner?: string }
        Returns: string
      }
      prod_delivery_archive: { Args: { p_delivery: string }; Returns: string }
      prod_delivery_unarchive: {
        Args: { p_delivery: string }
        Returns: undefined
      }
      prod_has_completed_sessions: {
        Args: { p_delivery: string }
        Returns: boolean
      }
      prod_is_session_trainer: {
        Args: { _session: string; _user: string }
        Returns: boolean
      }
      prod_my_trainer_tasks: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_name: string
          completed_at: string
          due_at: string
          id: string
          title: string
        }[]
      }
      prod_participant_remove: {
        Args: { p_participant: string }
        Returns: string
      }
      prod_participant_restore: {
        Args: { p_participant: string }
        Returns: undefined
      }
      prod_recompute: { Args: { _delivery: string }; Returns: undefined }
      prod_record_attendance: {
        Args: {
          p_hours: number
          p_note?: string
          p_participant: string
          p_session: string
          p_status: string
        }
        Returns: string
      }
      prod_sync_participants: { Args: { p_delivery: string }; Returns: number }
      prod_task_add: {
        Args: {
          p_blocks: boolean
          p_delivery: string
          p_due: string
          p_op: string
          p_owner: string
          p_title: string
        }
        Returns: string
      }
      prod_task_owner_ok: { Args: { p_owner: string }; Returns: boolean }
      prod_task_remove: { Args: { p_task: string }; Returns: undefined }
      prod_task_require: {
        Args: { p_task: string }
        Returns: {
          anchor: string
          blocks_start: boolean
          code: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          delivery_id: string
          due_at: string | null
          due_manual: boolean
          id: string
          manual: boolean
          offset_days: number
          owner_id: string | null
          owner_manual: boolean
          owner_role: string
          scope: string
          skip_reason: string | null
          skipped_at: string | null
          skipped_by: string | null
          started_at: string | null
          started_by: string | null
          template_task_id: string | null
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "prod_tasks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      prod_task_skip: {
        Args: { p_reason: string; p_task: string }
        Returns: undefined
      }
      prod_task_update: {
        Args: {
          p_blocks: boolean
          p_due: string
          p_owner: string
          p_task: string
          p_title: string
        }
        Returns: undefined
      }
      public_ai_consume: {
        Args: { p_scope: string; p_visitor: string }
        Returns: boolean
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      staff_has_editor_role: { Args: { _user_id: string }; Returns: boolean }
      staff_member_is_staff: { Args: { _user_id: string }; Returns: boolean }
      staff_user_has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "editor" | "trainer"
      cta_type: "enroll" | "ask"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "editor", "trainer"],
      cta_type: ["enroll", "ask"],
    },
  },
} as const
