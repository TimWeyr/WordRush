// Generated from the live WordRush schema on 16.12.2026.
// Only the five content tables. Column names stay in this file.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      universes: {
        Row: {
          available: boolean | null;
          background_gradient: Json | null;
          color_accent: string | null;
          color_primary: string | null;
          created_at: string | null;
          description: string | null;
          icon: string | null;
          id: string;
          language: string | null;
          laser_color: string | null;
          meta: Json | null;
          music: string | null;
          name: string;
          particle_effect: string | null;
          ship_skin: string | null;
          updated_at: string | null;
          uuid: string;
        };
      };
      themes: {
        Row: {
          background_gradient: Json | null;
          color_accent: string | null;
          color_primary: string | null;
          created_at: string | null;
          description: string | null;
          icon: string | null;
          id: string;
          laser_color: string | null;
          music: Json | null;
          name: string;
          obsoloete_uuid: string | null;
          particle_effect: string | null;
          universe_uuid: string;
          updated_at: string | null;
          uuid: string;
        };
      };
      chapters: {
        Row: {
          background_gradient: Json | null;
          backgroundimage: string | null;
          created_at: string | null;
          description: string | null;
          id: string | null;
          meta: Json | null;
          themes_uuid: string | null;
          themes_uuid_backup: string | null;
          title: string | null;
          updated_at: string | null;
          uuid: string;
        };
      };
      rounds: {
        Row: {
          chapter_id: string | null;
          chapter_uuid: string | null;
          created_at: string | null;
          detail: string | null;
          free_tier: boolean;
          game: string | null;
          id: string;
          intro_text: string | null;
          label: string | null;
          level: number | null;
          meta_difficulty_scaling: Json | null;
          meta_related: string[] | null;
          meta_source: string | null;
          meta_tags: string[] | null;
          published: boolean | null;
          source: string | null;
          updated_at: string | null;
          uuid: string;
          wave_duration: number | null;
        };
      };
      items: {
        Row: {
          appearance: string | null;
          behavior: string | null;
          collectionorder: number | null;
          color: string | null;
          context: string | null;
          created_at: string | null;
          damage: number | null;
          details: string | null;
          font_size: number | null;
          glow: boolean;
          hp: number | null;
          image: string | null;
          level: number | null;
          object_type: string;
          pattern: string | null;
          points: number | null;
          pulsate: boolean | null;
          redirect: string | null;
          round_id: string | null;
          round_uuid: string;
          shake: boolean;
          size: number | null;
          sound: string | null;
          source: string | null;
          spawn_delay: number | null;
          spawn_position: number | null;
          spawn_spread: number | null;
          speed: number | null;
          tier: number | null;
          type: string | null;
          updated_at: string | null;
          uuid: string;
          variant: string | null;
          word: string | null;
        };
      };
    };
  };
}
