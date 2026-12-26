-- Home page banner uploads: public Storage bucket for dashboard ad slides.
-- Banner list itself lives in app_settings['home_banners'] (JSONB), managed
-- from Admin -> Website Management -> Home Banners. No schema change needed.
INSERT INTO storage.buckets (id, name, public)
VALUES ('banners', 'banners', true)
ON CONFLICT (id) DO NOTHING;
