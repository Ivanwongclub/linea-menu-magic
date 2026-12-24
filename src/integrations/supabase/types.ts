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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      production_presets: {
        Row: { kind:string; name:string; config:Json }
        Insert: { kind:string; name:string; config?:Json }
        Update: { kind?:string; name?:string; config?:Json }
        Relationships: []
      }
      saved_products: {
        Row: {owner_id:string;product_id:string;quantity:number}
        Insert: {owner_id:string;product_id:string;quantity:number}
        Update: {quantity:number}
        Relationships: []
      }
      artwork_card_defaults: {
        Row: { model_key:string; finish_code:string }
        Insert: { model_key:string; finish_code:string }
        Update: { finish_code:string }
        Relationships: []
      }
      structure_history: {
        Row: { model_key: string; revision: number; part_count: number; groups: Json | null; changed_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      structure_templates: {
        Row: { id: string; label: string; source_key: string; category: string; parts: number; layout: Json; profile: Json; created_at: string; created_by: string | null }
        Insert: { label: string; source_key: string; category: string; parts: number; layout: Json; profile: Json }
        Update: never
        Relationships: []
      }
      brand_memberships: {
        Row: {
          brand_id: string
          created_at: string
          id: string
          role: Database["public"]["Enums"]["brand_role"]
          user_id: string
        }
        Insert: {
          brand_id: string
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["brand_role"]
          user_id: string
        }
        Update: {
          brand_id?: string
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["brand_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brand_memberships_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
        }
        Relationships: []
      }
      catalogue_editors: {
        Row: {
          granted_at: string
          user_id: string
        }
        Insert: {
          granted_at?: string
          user_id: string
        }
        Update: {
          granted_at?: string
          user_id?: string
        }
        Relationships: []
      }
      compliance_standards: {
        Row: {
          code: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      customization_requests: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          product_id: string | null
          request_code: string | null
          requirements: Json | null
          status: string
          team_id: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          product_id?: string | null
          request_code?: string | null
          requirements?: Json | null
          status?: string
          team_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          product_id?: string | null
          request_code?: string | null
          requirements?: Json | null
          status?: string
          team_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customization_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      design_assets: {
        Row: {
          brand_id: string | null
          created_at: string
          id: string
          kind: string
          mime_type: string | null
          original_filename: string | null
          owner_id: string
          size_bytes: number | null
          storage_path: string
        }
        Insert: {
          brand_id?: string | null
          created_at?: string
          id?: string
          kind: string
          mime_type?: string | null
          original_filename?: string | null
          owner_id: string
          size_bytes?: number | null
          storage_path: string
        }
        Update: {
          brand_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          mime_type?: string | null
          original_filename?: string | null
          owner_id?: string
          size_bytes?: number | null
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "design_assets_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      design_exports: {
        Row: {
          created_at: string
          export_type: string
          export_url: string | null
          id: string
          session_id: string
        }
        Insert: {
          created_at?: string
          export_type?: string
          export_url?: string | null
          id?: string
          session_id: string
        }
        Update: {
          created_at?: string
          export_type?: string
          export_url?: string | null
          id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "design_exports_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "design_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      design_layers: {
        Row: {
          created_at: string
          flip_x: boolean
          flip_y: boolean
          group_id: string | null
          id: string
          image_url: string | null
          is_locked: boolean
          is_visible: boolean
          layer_order: number
          layer_type: string
          name: string | null
          opacity: number
          product_id: string | null
          rotation: number
          scale: number
          session_id: string
          text_content: string | null
          text_style: Json | null
          x: number
          y: number
        }
        Insert: {
          created_at?: string
          flip_x?: boolean
          flip_y?: boolean
          group_id?: string | null
          id?: string
          image_url?: string | null
          is_locked?: boolean
          is_visible?: boolean
          layer_order: number
          layer_type?: string
          name?: string | null
          opacity?: number
          product_id?: string | null
          rotation?: number
          scale?: number
          session_id: string
          text_content?: string | null
          text_style?: Json | null
          x?: number
          y?: number
        }
        Update: {
          created_at?: string
          flip_x?: boolean
          flip_y?: boolean
          group_id?: string | null
          id?: string
          image_url?: string | null
          is_locked?: boolean
          is_visible?: boolean
          layer_order?: number
          layer_type?: string
          name?: string | null
          opacity?: number
          product_id?: string | null
          rotation?: number
          scale?: number
          session_id?: string
          text_content?: string | null
          text_style?: Json | null
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "design_layers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_layers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "design_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      design_quotes: {
        Row: {
          design_id: string
          design_version_id: string
          id: string
          notes: string | null
          quantity: number | null
          requested_at: string
          requested_by: string
          responded_at: string | null
          responded_by: string | null
          response_notes: string | null
          status: string
        }
        Insert: {
          design_id: string
          design_version_id: string
          id?: string
          notes?: string | null
          quantity?: number | null
          requested_at?: string
          requested_by: string
          responded_at?: string | null
          responded_by?: string | null
          response_notes?: string | null
          status?: string
        }
        Update: {
          design_id?: string
          design_version_id?: string
          id?: string
          notes?: string | null
          quantity?: number | null
          requested_at?: string
          requested_by?: string
          responded_at?: string | null
          responded_by?: string | null
          response_notes?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "design_quotes_design_id_fkey"
            columns: ["design_id"]
            isOneToOne: false
            referencedRelation: "designs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_quotes_design_version_id_fkey"
            columns: ["design_version_id"]
            isOneToOne: false
            referencedRelation: "design_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      design_sessions: {
        Row: {
          background_image_height: number | null
          background_image_url: string | null
          background_image_width: number | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          status: string
          team_id: string
          thumbnail_url: string | null
          updated_at: string
        }
        Insert: {
          background_image_height?: number | null
          background_image_url?: string | null
          background_image_width?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          status?: string
          team_id: string
          thumbnail_url?: string | null
          updated_at?: string
        }
        Update: {
          background_image_height?: number | null
          background_image_url?: string | null
          background_image_width?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          status?: string
          team_id?: string
          thumbnail_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      design_shares: {
        Row: {
          can_edit: boolean
          created_at: string
          created_by: string
          design_id: string
          id: string
          shared_with_user_id: string
        }
        Insert: {
          can_edit?: boolean
          created_at?: string
          created_by: string
          design_id: string
          id?: string
          shared_with_user_id: string
        }
        Update: {
          can_edit?: boolean
          created_at?: string
          created_by?: string
          design_id?: string
          id?: string
          shared_with_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "design_shares_design_id_fkey"
            columns: ["design_id"]
            isOneToOne: false
            referencedRelation: "designs"
            referencedColumns: ["id"]
          },
        ]
      }
      design_versions: {
        Row: {
          author_kind: string
          created_at: string
          created_by: string
          design_id: string
          id: string
          label: string | null
          recipe: Json
          snapshot: Json
          thumbnail_url: string | null
          version_number: number
        }
        Insert: {
          author_kind: string
          created_at?: string
          created_by: string
          design_id: string
          id?: string
          label?: string | null
          recipe: Json
          snapshot: Json
          thumbnail_url?: string | null
          version_number: number
        }
        Update: {
          author_kind?: string
          created_at?: string
          created_by?: string
          design_id?: string
          id?: string
          label?: string | null
          recipe?: Json
          snapshot?: Json
          thumbnail_url?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "design_versions_design_id_fkey"
            columns: ["design_id"]
            isOneToOne: false
            referencedRelation: "designs"
            referencedColumns: ["id"]
          },
        ]
      }
      designer_staff: {
        Row: {
          granted_at: string
          user_id: string
        }
        Insert: {
          granted_at?: string
          user_id: string
        }
        Update: {
          granted_at?: string
          user_id?: string
        }
        Relationships: []
      }
      designs: {
        Row: {
          brand_id: string | null
          created_at: string
          current_version_id: string | null
          draft_recipe: Json | null
          draft_updated_at: string | null
          id: string
          name: string
          owner_id: string
          product_id: string | null
          source_asset_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          brand_id?: string | null
          created_at?: string
          current_version_id?: string | null
          draft_recipe?: Json | null
          draft_updated_at?: string | null
          id?: string
          name: string
          owner_id: string
          product_id?: string | null
          source_asset_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          brand_id?: string | null
          created_at?: string
          current_version_id?: string | null
          draft_recipe?: Json | null
          draft_updated_at?: string | null
          id?: string
          name?: string
          owner_id?: string
          product_id?: string | null
          source_asset_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "designs_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "designs_current_version_id_fkey"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "design_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "designs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "designs_source_asset_id_fkey"
            columns: ["source_asset_id"]
            isOneToOne: false
            referencedRelation: "design_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      finish_base_families: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finish_coatings: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finish_effects: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finish_family_calibration: {
        Row: {
          base_family_code: string
          chart_chroma: number | null
          chroma_scale: number
          hue_shift_deg: number
          note: string | null
          oxide_l: number | null
          residual_hue_deg: number | null
          residual_l: number | null
          rows_used: number
          value: number
        }
        Insert: {
          base_family_code: string
          chart_chroma?: number | null
          chroma_scale?: number
          hue_shift_deg?: number
          note?: string | null
          oxide_l?: number | null
          residual_hue_deg?: number | null
          residual_l?: number | null
          rows_used?: number
          value?: number
        }
        Update: {
          base_family_code?: string
          chart_chroma?: number | null
          chroma_scale?: number
          hue_shift_deg?: number
          note?: string | null
          oxide_l?: number | null
          residual_hue_deg?: number | null
          residual_l?: number | null
          rows_used?: number
          value?: number
        }
        Relationships: []
      }
      finish_patterns: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finish_processes: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          max_deboss_depth_mm: number | null
          min_deboss_depth_mm: number | null
          min_feature_mm: number | null
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          max_deboss_depth_mm?: number | null
          min_deboss_depth_mm?: number | null
          min_feature_mm?: number | null
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          max_deboss_depth_mm?: number | null
          min_deboss_depth_mm?: number | null
          min_feature_mm?: number | null
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finish_surfaces: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finish_swatch_measurements: {
        Row: {
          chart_page: string
          cyc_code: string
          glare_flag: boolean
          hex_srgb: string
          lum_p10: number
          lum_p90: number
          name_en: string
          notes: string | null
        }
        Insert: {
          chart_page: string
          cyc_code: string
          glare_flag: boolean
          hex_srgb: string
          lum_p10: number
          lum_p90: number
          name_en: string
          notes?: string | null
        }
        Update: {
          chart_page?: string
          cyc_code?: string
          glare_flag?: boolean
          hex_srgb?: string
          lum_p10?: number
          lum_p90?: number
          name_en?: string
          notes?: string | null
        }
        Relationships: []
      }
      finish_tints: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finish_tones: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      finishes: {
        Row: {
          anisotropy: number
          base_color_hex: string | null
          base_family_id: string | null
          chart_page: string | null
          clearcoat: number
          clearcoat_roughness: number
          coating_id: string | null
          created_at: string
          cyc_code: string | null
          effect_id: string | null
          factory_name_en: string
          factory_name_zh_hans: string | null
          factory_name_zh_hant: string | null
          hex_approx: string | null
          id: string
          is_public: boolean
          is_standard: boolean
          marketing_name: string
          marketing_name_zh_hans: string | null
          marketing_name_zh_hant: string | null
          metalness: number
          notes: string | null
          oxide_color_hex: string | null
          pattern_id: string | null
          process_id: string | null
          roughness: number
          sort_order: number
          status: string
          surface_id: string | null
          swatch_url: string | null
          tint_id: string | null
          tone_id: string | null
          two_tone: boolean
          updated_at: string
        }
        Insert: {
          anisotropy: number
          base_color_hex?: string | null
          base_family_id?: string | null
          chart_page?: string | null
          clearcoat?: number
          clearcoat_roughness?: number
          coating_id?: string | null
          created_at?: string
          cyc_code?: string | null
          effect_id?: string | null
          factory_name_en: string
          factory_name_zh_hans?: string | null
          factory_name_zh_hant?: string | null
          hex_approx?: string | null
          id?: string
          is_public?: boolean
          is_standard?: boolean
          marketing_name: string
          marketing_name_zh_hans?: string | null
          marketing_name_zh_hant?: string | null
          metalness: number
          notes?: string | null
          oxide_color_hex?: string | null
          pattern_id?: string | null
          process_id?: string | null
          roughness: number
          sort_order?: number
          status?: string
          surface_id?: string | null
          swatch_url?: string | null
          tint_id?: string | null
          tone_id?: string | null
          two_tone?: boolean
          updated_at?: string
        }
        Update: {
          anisotropy?: number
          base_color_hex?: string | null
          base_family_id?: string | null
          chart_page?: string | null
          clearcoat?: number
          clearcoat_roughness?: number
          coating_id?: string | null
          created_at?: string
          cyc_code?: string | null
          effect_id?: string | null
          factory_name_en?: string
          factory_name_zh_hans?: string | null
          factory_name_zh_hant?: string | null
          hex_approx?: string | null
          id?: string
          is_public?: boolean
          is_standard?: boolean
          marketing_name?: string
          marketing_name_zh_hans?: string | null
          marketing_name_zh_hant?: string | null
          metalness?: number
          notes?: string | null
          oxide_color_hex?: string | null
          pattern_id?: string | null
          process_id?: string | null
          roughness?: number
          sort_order?: number
          status?: string
          surface_id?: string | null
          swatch_url?: string | null
          tint_id?: string | null
          tone_id?: string | null
          two_tone?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "finishes_base_family_id_fkey"
            columns: ["base_family_id"]
            isOneToOne: false
            referencedRelation: "finish_base_families"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finishes_coating_id_fkey"
            columns: ["coating_id"]
            isOneToOne: false
            referencedRelation: "finish_coatings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finishes_effect_id_fkey"
            columns: ["effect_id"]
            isOneToOne: false
            referencedRelation: "finish_effects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finishes_pattern_id_fkey"
            columns: ["pattern_id"]
            isOneToOne: false
            referencedRelation: "finish_patterns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finishes_process_id_fkey"
            columns: ["process_id"]
            isOneToOne: false
            referencedRelation: "finish_processes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finishes_surface_id_fkey"
            columns: ["surface_id"]
            isOneToOne: false
            referencedRelation: "finish_surfaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finishes_tint_id_fkey"
            columns: ["tint_id"]
            isOneToOne: false
            referencedRelation: "finish_tints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finishes_tone_id_fkey"
            columns: ["tone_id"]
            isOneToOne: false
            referencedRelation: "finish_tones"
            referencedColumns: ["id"]
          },
        ]
      }
      flipbook_brochures: {
        Row: {
          cover_image_url: string | null
          created_at: string
          description: string | null
          id: string
          slug: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          slug: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          slug?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      flipbook_hotlinks: {
        Row: {
          height: number | null
          id: string
          label: string | null
          page_id: string
          url: string | null
          width: number | null
          x: number | null
          y: number | null
        }
        Insert: {
          height?: number | null
          id?: string
          label?: string | null
          page_id: string
          url?: string | null
          width?: number | null
          x?: number | null
          y?: number | null
        }
        Update: {
          height?: number | null
          id?: string
          label?: string | null
          page_id?: string
          url?: string | null
          width?: number | null
          x?: number | null
          y?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "flipbook_hotlinks_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "flipbook_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      flipbook_pages: {
        Row: {
          brochure_id: string
          id: string
          image_url: string
          page_number: number
        }
        Insert: {
          brochure_id: string
          id?: string
          image_url: string
          page_number: number
        }
        Update: {
          brochure_id?: string
          id?: string
          image_url?: string
          page_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "flipbook_pages_brochure_id_fkey"
            columns: ["brochure_id"]
            isOneToOne: false
            referencedRelation: "flipbook_brochures"
            referencedColumns: ["id"]
          },
        ]
      }
      product_attachments: {
        Row: {
          code: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          sort_order: number
        }
        Insert: {
          code: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Update: {
          code?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      product_categories: {
        Row: {
          created_at: string
          family_id: string | null
          icon_url: string | null
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          slug: string | null
          sort_order: number
        }
        Insert: {
          created_at?: string
          family_id?: string | null
          icon_url?: string | null
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          slug?: string | null
          sort_order?: number
        }
        Update: {
          created_at?: string
          family_id?: string | null
          icon_url?: string | null
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          slug?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_family_id_fkey"
            columns: ["family_id"]
            isOneToOne: false
            referencedRelation: "product_families"
            referencedColumns: ["id"]
          },
        ]
      }
      product_category_map: {
        Row: {
          category_id: string
          is_primary: boolean
          product_id: string
        }
        Insert: {
          category_id: string
          is_primary?: boolean
          product_id: string
        }
        Update: {
          category_id?: string
          is_primary?: boolean
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_category_map_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_category_map_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_certification_map: {
        Row: {
          certification_id: string
          product_id: string
        }
        Insert: {
          certification_id: string
          product_id: string
        }
        Update: {
          certification_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_certification_map_certification_id_fkey"
            columns: ["certification_id"]
            isOneToOne: false
            referencedRelation: "product_certifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_certification_map_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_certifications: {
        Row: {
          abbreviation: string | null
          id: string
          logo_url: string | null
          name: string
        }
        Insert: {
          abbreviation?: string | null
          id?: string
          logo_url?: string | null
          name: string
        }
        Update: {
          abbreviation?: string | null
          id?: string
          logo_url?: string | null
          name?: string
        }
        Relationships: []
      }
      product_colours: {
        Row: {
          hex: string | null
          id: string
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          product_id: string
          sort_order: number
        }
        Insert: {
          hex?: string | null
          id?: string
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          product_id: string
          sort_order?: number
        }
        Update: {
          hex?: string | null
          id?: string
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_colours_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_compliance_map: {
        Row: {
          product_id: string
          standard_id: string
        }
        Insert: {
          product_id: string
          standard_id: string
        }
        Update: {
          product_id?: string
          standard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_compliance_map_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_compliance_map_standard_id_fkey"
            columns: ["standard_id"]
            isOneToOne: false
            referencedRelation: "compliance_standards"
            referencedColumns: ["id"]
          },
        ]
      }
      product_families: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          segment: string
          slug: string
          sort_order: number
          tagline: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          segment?: string
          slug: string
          sort_order?: number
          tagline?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          segment?: string
          slug?: string
          sort_order?: number
          tagline?: string | null
        }
        Relationships: []
      }
      product_finishes: {
        Row: {
          finish_id: string
          product_id: string
          sort_order: number
        }
        Insert: {
          finish_id: string
          product_id: string
          sort_order?: number
        }
        Update: {
          finish_id?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_finishes_finish_id_fkey"
            columns: ["finish_id"]
            isOneToOne: false
            referencedRelation: "finishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_finishes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt_text: string | null
          created_at: string
          id: string
          is_primary: boolean
          product_id: string
          sort_order: number
          url: string
        }
        Insert: {
          alt_text?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          product_id: string
          sort_order?: number
          url: string
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          id?: string
          is_primary?: boolean
          product_id?: string
          sort_order?: number
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_industries: {
        Row: {
          id: string
          name: string
          slug: string | null
          sort_order: number
        }
        Insert: {
          id?: string
          name: string
          slug?: string | null
          sort_order?: number
        }
        Update: {
          id?: string
          name?: string
          slug?: string | null
          sort_order?: number
        }
        Relationships: []
      }
      product_industry_map: {
        Row: {
          industry_id: string
          product_id: string
        }
        Insert: {
          industry_id: string
          product_id: string
        }
        Update: {
          industry_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_industry_map_industry_id_fkey"
            columns: ["industry_id"]
            isOneToOne: false
            referencedRelation: "product_industries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_industry_map_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_material_map: {
        Row: {
          material_id: string
          product_id: string
        }
        Insert: {
          material_id: string
          product_id: string
        }
        Update: {
          material_id?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_material_map_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "product_materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_material_map_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_materials: {
        Row: {
          id: string
          is_active: boolean
          is_metal: boolean
          is_sustainable: boolean
          name: string
          name_zh_hans: string | null
          name_zh_hant: string | null
          slug: string | null
        }
        Insert: {
          id?: string
          is_active?: boolean
          is_metal?: boolean
          is_sustainable?: boolean
          name: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          slug?: string | null
        }
        Update: {
          id?: string
          is_active?: boolean
          is_metal?: boolean
          is_sustainable?: boolean
          name?: string
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          slug?: string | null
        }
        Relationships: []
      }
      artwork_reviews: {
        Row: { sha:string; category:string; subtype:string; finish:string; revision:number; product_id:string|null; updated_by:string }
        Insert: never
        Update: never
        Relationships: []
      }
      artwork_catalogues: {
        Row: { digest:string; cards:Json; created_at:string; created_by:string }
        Insert: { digest:string; cards:Json }
        Update: never
        Relationships: []
      }
      artwork_jobs: {
        Row: { fingerprint:string; edition:number; family:string; state:"queued"|"working"|"failed"|"done"; report:Json; note:string|null }
        Insert: never
        Update: never
        Relationships: []
      }
      artwork_releases: {
        Row: { fingerprint:string; serial_no:number; model_key:string; layers:number[]; chunks:string[]; category:string; cards:string[]; stage:"review"|"approved"|"live"|"archived"; revision:number; changed_by:string; changed_at:string }
        Insert: { fingerprint:string; layers:number[]; chunks:string[] }
        Update: never
        Relationships: []
      }
      artwork_intakes: {
        Row: { fingerprint:string; sku:string; product_id:string|null; files:Json; created_at:string; created_by:string }
        Insert: { fingerprint:string; sku:string; product_id:string|null; files:Json }
        Update: never
        Relationships: []
      }
      artwork_processing: {
        Row: { model_key:string; stage:string; revision:number; rules:Json }
        Insert: { model_key:string; stage:string; revision:number; rules:Json }
        Update: { revision:number; rules:Json }
        Relationships: []
      }
      product_processing_rules: {
        Row: { product_id: string; stage: string; storage_path: string; scale_factor: number; revision: number; rules: Json; updated_by: string; updated_at: string }
        Insert: { product_id: string; stage: string; storage_path: string; scale_factor: number; revision: number; rules: Json }
        Update: { storage_path: string; scale_factor: number; revision: number; rules: Json }
        Relationships: []
      }
      product_model_formats: {
        Row: {
          format: string
          primary_storage_path: string
          product_id: string
          raw_primary: number
          scale_factor: number | null
          storage_path: string
        }
        Insert: {
          format: string
          primary_storage_path: string
          product_id: string
          raw_primary: number
          scale_factor?: number | null
          storage_path: string
        }
        Update: {
          format?: string
          primary_storage_path?: string
          product_id?: string
          raw_primary?: number
          scale_factor?: number | null
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_model_formats_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_size_variants: {
        Row: {
          id: string
          is_default: boolean
          product_id: string
          size_label: string | null
          size_ligne: number | null
          size_primary_mm: number
          size_secondary_mm: number | null
          sort_order: number
          thickness_mm: number | null
          weight_g: number | null
        }
        Insert: {
          id?: string
          is_default?: boolean
          product_id: string
          size_label?: string | null
          size_ligne?: number | null
          size_primary_mm: number
          size_secondary_mm?: number | null
          sort_order?: number
          thickness_mm?: number | null
          weight_g?: number | null
        }
        Update: {
          id?: string
          is_default?: boolean
          product_id?: string
          size_label?: string | null
          size_ligne?: number | null
          size_primary_mm?: number
          size_secondary_mm?: number | null
          sort_order?: number
          thickness_mm?: number | null
          weight_g?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "product_size_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_tag_map: {
        Row: {
          product_id: string
          tag_id: string
        }
        Insert: {
          product_id: string
          tag_id: string
        }
        Update: {
          product_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_tag_map_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_tag_map_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "product_tags"
            referencedColumns: ["id"]
          },
        ]
      }
      product_tags: {
        Row: {
          color: string | null
          id: string
          name: string
          slug: string | null
        }
        Insert: {
          color?: string | null
          id?: string
          name: string
          slug?: string | null
        }
        Update: {
          color?: string | null
          id?: string
          name?: string
          slug?: string | null
        }
        Relationships: []
      }
      product_editor_drafts: {
        Row: {product_id:string;editor:string;fields:Json}
        Insert: {product_id:string;editor?:string;fields:Json}
        Update: {fields:Json}
        Relationships: []
      }
      catalogue_options: {
        Row: {id:string;kind:string;name:string;name_zh_hant:string;name_zh_hans:string;is_active:boolean;sort_order:number}
        Insert: {kind:string;name:string;name_zh_hant:string;name_zh_hans:string;is_active?:boolean;sort_order?:number}
        Update: {name?:string;name_zh_hant?:string;name_zh_hans?:string;is_active?:boolean;sort_order?:number}
        Relationships: []
      }
      products: {
        Row: {
          artwork_key: string | null
          size_text: string | null
          material_content: string | null
          recycled: boolean | null
          recycled_material: string | null
          recycled_percent: number | null
          attachment_id: string | null
          brand_id: string | null
          created_at: string
          default_finish_id: string | null
          description: string | null
          description_en: string | null
          description_zh_hans: string | null
          description_zh_hant: string | null
          face_style: string | null
          hole_count: number | null
          id: string
          is_customizable: boolean
          is_public: boolean
          item_code: string | null
          lead_time_max_days: number | null
          lead_time_min_days: number | null
          logo_customisable: boolean
          material_id: string | null
          model_branding_groups: Json
          model_branding_reference: Json | null
          model_raw_bounds: Json | null
          model_scale_confirmed_at: string | null
          model_scale_confirmed_by: string | null
          model_scale_factor: number | null
          model_scale_method: string | null
          model_scale_reference_variant_id: string | null
          model_scale_status: string
          model_storage_path: string | null
          model_url: string | null
          moq_qty: number | null
          moq_unit: string | null
          name: string
          name_en: string | null
          name_zh_hans: string | null
          name_zh_hant: string | null
          nickel_release_compliant: boolean | null
          origin: string | null
          production: Json | null
          sample_time_days: number | null
          slug: string
          sort_order: number
          specifications: Json | null
          status: string
          tensile_strength: string | null
          thumbnail_url: string | null
          updated_at: string
          wash_resistance: string | null
        }
        Insert: {
          artwork_key?: string | null
          size_text?: string | null
          material_content?: string | null
          recycled?: boolean | null
          recycled_material?: string | null
          recycled_percent?: number | null
          attachment_id?: string | null
          brand_id?: string | null
          created_at?: string
          default_finish_id?: string | null
          description?: string | null
          description_en?: string | null
          description_zh_hans?: string | null
          description_zh_hant?: string | null
          face_style?: string | null
          hole_count?: number | null
          id?: string
          is_customizable?: boolean
          is_public?: boolean
          item_code?: string | null
          lead_time_max_days?: number | null
          lead_time_min_days?: number | null
          logo_customisable?: boolean
          material_id?: string | null
          model_branding_groups?: Json
          model_branding_reference?: Json | null
          model_raw_bounds?: Json | null
          model_scale_confirmed_at?: string | null
          model_scale_confirmed_by?: string | null
          model_scale_factor?: number | null
          model_scale_method?: string | null
          model_scale_reference_variant_id?: string | null
          model_scale_status?: string
          model_storage_path?: string | null
          model_url?: string | null
          moq_qty?: number | null
          moq_unit?: string | null
          name: string
          name_en?: string | null
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          nickel_release_compliant?: boolean | null
          origin?: string | null
          production?: Json | null
          sample_time_days?: number | null
          slug: string
          sort_order?: number
          specifications?: Json | null
          status?: string
          tensile_strength?: string | null
          thumbnail_url?: string | null
          updated_at?: string
          wash_resistance?: string | null
        }
        Update: {
          artwork_key?: string | null
          size_text?: string | null
          material_content?: string | null
          recycled?: boolean | null
          recycled_material?: string | null
          recycled_percent?: number | null
          attachment_id?: string | null
          brand_id?: string | null
          created_at?: string
          default_finish_id?: string | null
          description?: string | null
          description_en?: string | null
          description_zh_hans?: string | null
          description_zh_hant?: string | null
          face_style?: string | null
          hole_count?: number | null
          id?: string
          is_customizable?: boolean
          is_public?: boolean
          item_code?: string | null
          lead_time_max_days?: number | null
          lead_time_min_days?: number | null
          logo_customisable?: boolean
          material_id?: string | null
          model_branding_groups?: Json
          model_branding_reference?: Json | null
          model_raw_bounds?: Json | null
          model_scale_confirmed_at?: string | null
          model_scale_confirmed_by?: string | null
          model_scale_factor?: number | null
          model_scale_method?: string | null
          model_scale_reference_variant_id?: string | null
          model_scale_status?: string
          model_storage_path?: string | null
          model_url?: string | null
          moq_qty?: number | null
          moq_unit?: string | null
          name?: string
          name_en?: string | null
          name_zh_hans?: string | null
          name_zh_hant?: string | null
          nickel_release_compliant?: boolean | null
          origin?: string | null
          production?: Json | null
          sample_time_days?: number | null
          slug?: string
          sort_order?: number
          specifications?: Json | null
          status?: string
          tensile_strength?: string | null
          thumbnail_url?: string | null
          updated_at?: string
          wash_resistance?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_attachment_id_fkey"
            columns: ["attachment_id"]
            isOneToOne: false
            referencedRelation: "product_attachments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_default_finish_id_fkey"
            columns: ["default_finish_id"]
            isOneToOne: false
            referencedRelation: "finishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "product_materials"
            referencedColumns: ["id"]
          },
        ]
      }
      user_library_items: {
        Row: {
          added_at: string
          added_by: string | null
          custom_brand: string | null
          custom_description: string | null
          custom_name: string | null
          custom_specs: Json | null
          downloadable_files: Json | null
          id: string
          is_admin_default: boolean | null
          is_favourite: boolean
          notes: string | null
          product_id: string
          team_id: string
          team_name: string | null
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          custom_brand?: string | null
          custom_description?: string | null
          custom_name?: string | null
          custom_specs?: Json | null
          downloadable_files?: Json | null
          id?: string
          is_admin_default?: boolean | null
          is_favourite?: boolean
          notes?: string | null
          product_id: string
          team_id: string
          team_name?: string | null
        }
        Update: {
          added_at?: string
          added_by?: string | null
          custom_brand?: string | null
          custom_description?: string | null
          custom_name?: string | null
          custom_specs?: Json | null
          downloadable_files?: Json | null
          id?: string
          is_admin_default?: boolean | null
          is_favourite?: boolean
          notes?: string | null
          product_id?: string
          team_id?: string
          team_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_library_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      production_coverage: { Args: Record<never,never>; Returns: Json }
      import_history: { Args: { undo: string | null }; Returns: Json }
      import_products: { Args: { rows_in: Json; action_in: string }; Returns: Json }
      apply_structure_template: {
        Args: {k:string;parts:number;expected:number;layout:Json;template_id:string;category_name:string;private_model:boolean}
        Returns: number
      }
      artwork_structure: { Args: { k: string }; Returns: Json }
      production_history: { Args: Record<PropertyKey, never>; Returns: Json }
      attach_design_views: { Args:{d:string;stamp_at:string;front_image:string;back_image:string;side_image:string}; Returns:boolean }
      production_batch: { Args: { changes?: Json; restore_id?:string }; Returns:string }
      attach_design_proof: { Args:{d:string;stamp_at:string;photo:string}; Returns:boolean }
      save_artwork_structure: { Args: { k: string; parts: number; expected: number; layout?: Json }; Returns: number }
      sales_access: { Args: never; Returns: boolean }
      sales_queue: { Args: { p: Json }; Returns: Json }
      sales_followup: { Args: { p: Json }; Returns: undefined }
      sales_submit: { Args: { p: Json }; Returns: string }
      sales_inbox: { Args: { p: Json }; Returns: Json }
      sales_action: { Args: { p: Json }; Returns: undefined }
      save_artwork_review: {
        Args: { p_sha:string; p_category:string; p_subtype:string; p_finish:string; p_revision:number; p_name:string|null; p_code:string|null; p_category_id:string|null }
        Returns: Database["public"]["Tables"]["artwork_reviews"]["Row"]
      }
      editor_trials: { Args: Record<never,never>; Returns:Json }
      cms_model_owner: {Args:{k:string};Returns:{product:string;brand:string|null}[]}
      cms_models: { Args: Record<never,never>; Returns:Json }
      cms_members: { Args: Record<never,never>; Returns:Json }
      editor_surfaces: { Args: Record<never,never>; Returns:Json }
      retry_artwork: { Args:{item:string}; Returns:undefined }
      saved_surface: { Args:{k:string}; Returns:Json }
      release_artwork: { Args:{ids:string[];versions:number[];action:string;label?:string;pictures?:string[]}; Returns:undefined }
      artwork_access: { Args: Record<never,never>; Returns:boolean }
      finish_derive: {
        Args: { p: Database["public"]["Tables"]["finishes"]["Row"] }
        Returns: Record<string, unknown>
      }
      finish_lab_in_gamut: {
        Args: { p_chroma: number; p_h: number; p_l: number }
        Returns: Record<string, unknown>
      }
      finish_lab_to_linear: {
        Args: { p_a: number; p_b: number; p_l: number }
        Returns: Record<string, unknown>
      }
      finish_linear_to_lab: {
        Args: { p_b: number; p_g: number; p_r: number }
        Returns: Record<string, unknown>
      }
      finish_linear_to_srgb_hex: {
        Args: { p_b: number; p_g: number; p_r: number }
        Returns: string
      }
      finish_material_params: {
        Args: {
          p_base_family: string
          p_coating: string
          p_effect: string
          p_pattern: string
          p_process: string
          p_surface: string
          p_tint: string
          p_tone: string
        }
        Returns: Record<string, unknown>
      }
      finish_metal_f0: {
        Args: { p_metal: string }
        Returns: Record<string, unknown>
      }
      finish_painted_material: {
        Args: { p_coating: string; p_cyc_code: string; p_hex_approx: string }
        Returns: Record<string, unknown>
      }
      finish_plated_material: {
        Args: {
          p_base_family: string
          p_effect: string
          p_surface: string
          p_tint: string
          p_tone: string
        }
        Returns: Record<string, unknown>
      }
      finish_recompute_materials: { Args: never; Returns: number }
      user_has_brand: {
        Args: { _brand_id: string; _user_id: string }
        Returns: boolean
      }
      user_has_brand_role: {
        Args: {
          _brand_id: string
          _roles: Database["public"]["Enums"]["brand_role"][]
          _user_id: string
        }
        Returns: boolean
      }
      user_has_design_share: {
        Args: { _design_id: string; _user_id: string }
        Returns: boolean
      }
      user_is_brand_manager_or_owner: {
        Args: { _user_id: string }
        Returns: boolean
      }
      user_is_catalogue_editor: { Args: { _user_id: string }; Returns: boolean }
      user_is_designer_staff: { Args: { _user_id: string }; Returns: boolean }
    }
    Enums: {
      brand_role: "member" | "manager" | "owner"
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
      brand_role: ["member", "manager", "owner"],
    },
  },
} as const
