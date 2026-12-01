-- CivicSense Database Schema
-- Complete schema for civic issue reporting platform

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ============================================
-- USERS AND PROFILES
-- ============================================

-- User profiles (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT,
    username TEXT UNIQUE,
    avatar_url TEXT,
    phone TEXT,
    bio TEXT,
    location TEXT,
    role TEXT DEFAULT 'citizen' CHECK (role IN ('citizen', 'official', 'admin', 'moderator')),
    is_verified BOOLEAN DEFAULT FALSE,
    points INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    badges JSONB DEFAULT '[]'::jsonb,
    settings JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_login_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT TRUE
);

-- User statistics
CREATE TABLE IF NOT EXISTS public.user_stats (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    issues_reported INTEGER DEFAULT 0,
    issues_resolved INTEGER DEFAULT 0,
    comments_made INTEGER DEFAULT 0,
    votes_cast INTEGER DEFAULT 0,
    followers_count INTEGER DEFAULT 0,
    following_count INTEGER DEFAULT 0,
    reputation_score DECIMAL(10,2) DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================
-- ISSUES
-- ============================================

-- Issue categories
CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,
    icon TEXT,
    color TEXT,
    parent_id UUID REFERENCES public.categories(id),
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Issues/Reports
CREATE TABLE IF NOT EXISTS public.issues (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category_id UUID REFERENCES public.categories(id) NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    
    -- Location data
    location_name TEXT,
    location_address TEXT,
    latitude DECIMAL(10,8),
    longitude DECIMAL(11,8),
    location_point GEOGRAPHY(POINT, 4326),
    ward_number TEXT,
    district TEXT,
    city TEXT,
    state TEXT,
    country TEXT DEFAULT 'India',
    
    -- Status and priority
    status TEXT DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'in_progress', 'resolved', 'closed', 'rejected')),
    priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    severity TEXT DEFAULT 'minor' CHECK (severity IN ('minor', 'moderate', 'major', 'critical')),
    
    -- Media
    images JSONB DEFAULT '[]'::jsonb,
    videos JSONB DEFAULT '[]'::jsonb,
    documents JSONB DEFAULT '[]'::jsonb,
    
    -- Engagement metrics
    views_count INTEGER DEFAULT 0,
    votes_count INTEGER DEFAULT 0,
    comments_count INTEGER DEFAULT 0,
    shares_count INTEGER DEFAULT 0,
    followers_count INTEGER DEFAULT 0,
    
    -- Officials and assignment
    assigned_to UUID REFERENCES public.profiles(id),
    assigned_at TIMESTAMP WITH TIME ZONE,
    department TEXT,
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    closed_at TIMESTAMP WITH TIME ZONE,
    
    -- Additional flags
    is_anonymous BOOLEAN DEFAULT FALSE,
    is_verified BOOLEAN DEFAULT FALSE,
    is_featured BOOLEAN DEFAULT FALSE,
    is_archived BOOLEAN DEFAULT FALSE,
    
    -- Metadata
    tags TEXT[] DEFAULT ARRAY[]::TEXT[],
    metadata JSONB DEFAULT '{}'::jsonb,
    
    -- Search
    search_vector tsvector
);

-- Create spatial index
CREATE INDEX IF NOT EXISTS idx_issues_location ON public.issues USING GIST (location_point);

-- Create full-text search index
CREATE INDEX IF NOT EXISTS idx_issues_search ON public.issues USING GIN (search_vector);

-- Create other useful indexes
CREATE INDEX IF NOT EXISTS idx_issues_user_id ON public.issues(user_id);
CREATE INDEX IF NOT EXISTS idx_issues_category_id ON public.issues(category_id);
CREATE INDEX IF NOT EXISTS idx_issues_status ON public.issues(status);
CREATE INDEX IF NOT EXISTS idx_issues_created_at ON public.issues(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_issues_city_status ON public.issues(city, status);

-- ============================================
-- ISSUE UPDATES AND TIMELINE
-- ============================================

-- Issue status updates/timeline
CREATE TABLE IF NOT EXISTS public.issue_updates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    issue_id UUID REFERENCES public.issues(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    update_type TEXT NOT NULL CHECK (update_type IN ('status_change', 'comment', 'assignment', 'media', 'other')),
    old_value TEXT,
    new_value TEXT,
    description TEXT,
    images JSONB DEFAULT '[]'::jsonb,
    is_official BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_issue_updates_issue_id ON public.issue_updates(issue_id);

-- ============================================
-- COMMENTS
-- ============================================

-- Comments on issues
CREATE TABLE IF NOT EXISTS public.comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    issue_id UUID REFERENCES public.issues(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    parent_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    images JSONB DEFAULT '[]'::jsonb,
    is_official BOOLEAN DEFAULT FALSE,
    is_edited BOOLEAN DEFAULT FALSE,
    edited_at TIMESTAMP WITH TIME ZONE,
    votes_count INTEGER DEFAULT 0,
    replies_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comments_issue_id ON public.comments(issue_id);
CREATE INDEX IF NOT EXISTS idx_comments_user_id ON public.comments(user_id);
CREATE INDEX IF NOT EXISTS idx_comments_parent_id ON public.comments(parent_id);

-- ============================================
-- VOTES AND REACTIONS
-- ============================================

-- Issue votes
CREATE TABLE IF NOT EXISTS public.issue_votes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    issue_id UUID REFERENCES public.issues(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    vote_type TEXT NOT NULL CHECK (vote_type IN ('up', 'down')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(issue_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_issue_votes_issue_id ON public.issue_votes(issue_id);
CREATE INDEX IF NOT EXISTS idx_issue_votes_user_id ON public.issue_votes(user_id);

-- Comment votes
CREATE TABLE IF NOT EXISTS public.comment_votes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    vote_type TEXT NOT NULL CHECK (vote_type IN ('up', 'down')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_votes_comment_id ON public.comment_votes(comment_id);

-- ============================================
-- FOLLOWING AND BOOKMARKS
-- ============================================

-- Issue followers
CREATE TABLE IF NOT EXISTS public.issue_followers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    issue_id UUID REFERENCES public.issues(id) ON DELETE CASCADE NOT NULL,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(issue_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_issue_followers_issue_id ON public.issue_followers(issue_id);
CREATE INDEX IF NOT EXISTS idx_issue_followers_user_id ON public.issue_followers(user_id);

-- User follows (social following)
CREATE TABLE IF NOT EXISTS public.user_follows (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    follower_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    following_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(follower_id, following_id),
    CHECK (follower_id != following_id)
);

CREATE INDEX IF NOT EXISTS idx_user_follows_follower ON public.user_follows(follower_id);
CREATE INDEX IF NOT EXISTS idx_user_follows_following ON public.user_follows(following_id);

-- ============================================
-- NOTIFICATIONS
-- ============================================

-- Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('issue_update', 'comment', 'vote', 'assignment', 'mention', 'follower', 'achievement', 'system')),
    title TEXT NOT NULL,
    message TEXT,
    link TEXT,
    data JSONB DEFAULT '{}'::jsonb,
    is_read BOOLEAN DEFAULT FALSE,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id, is_read, created_at DESC);

-- ============================================
-- GAMIFICATION
-- ============================================

-- Achievements/Badges
CREATE TABLE IF NOT EXISTS public.achievements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    icon TEXT,
    points INTEGER DEFAULT 0,
    category TEXT CHECK (category IN ('reporting', 'engagement', 'impact', 'community', 'special')),
    requirement JSONB DEFAULT '{}'::jsonb,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- User achievements
CREATE TABLE IF NOT EXISTS public.user_achievements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    achievement_id UUID REFERENCES public.achievements(id) ON DELETE CASCADE NOT NULL,
    earned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user_id ON public.user_achievements(user_id);

-- Points history
CREATE TABLE IF NOT EXISTS public.points_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    points INTEGER NOT NULL,
    action_type TEXT NOT NULL,
    description TEXT,
    reference_id UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_points_history_user_id ON public.points_history(user_id);

-- ============================================
-- REPORTS AND MODERATION
-- ============================================

-- Content reports (for moderation)
CREATE TABLE IF NOT EXISTS public.content_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reporter_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    content_type TEXT NOT NULL CHECK (content_type IN ('issue', 'comment', 'user')),
    content_id UUID NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('spam', 'inappropriate', 'misleading', 'harassment', 'other')),
    description TEXT,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'resolved', 'dismissed')),
    reviewed_by UUID REFERENCES public.profiles(id),
    reviewed_at TIMESTAMP WITH TIME ZONE,
    resolution_note TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_reports_content ON public.content_reports(content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_status ON public.content_reports(status);

-- ============================================
-- ANALYTICS AND METRICS
-- ============================================

-- Daily statistics
CREATE TABLE IF NOT EXISTS public.daily_stats (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    date DATE NOT NULL UNIQUE,
    total_issues INTEGER DEFAULT 0,
    new_issues INTEGER DEFAULT 0,
    resolved_issues INTEGER DEFAULT 0,
    active_users INTEGER DEFAULT 0,
    new_users INTEGER DEFAULT 0,
    total_comments INTEGER DEFAULT 0,
    total_votes INTEGER DEFAULT 0,
    city_breakdown JSONB DEFAULT '{}'::jsonb,
    category_breakdown JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================
-- FUNCTIONS AND TRIGGERS
-- ============================================

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to update search vector for issues
CREATE OR REPLACE FUNCTION update_issue_search_vector()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_vector := 
        setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
        setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'B') ||
        setweight(to_tsvector('english', COALESCE(NEW.location_name, '')), 'C') ||
        setweight(to_tsvector('english', array_to_string(NEW.tags, ' ')), 'D');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to update location point from lat/lng
CREATE OR REPLACE FUNCTION update_location_point()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
        NEW.location_point := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to increment issue comments count
CREATE OR REPLACE FUNCTION increment_issue_comments()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.issues 
    SET comments_count = comments_count + 1 
    WHERE id = NEW.issue_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to decrement issue comments count
CREATE OR REPLACE FUNCTION decrement_issue_comments()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.issues 
    SET comments_count = GREATEST(comments_count - 1, 0)
    WHERE id = OLD.issue_id;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

-- Function to update issue votes count
CREATE OR REPLACE FUNCTION update_issue_votes_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE public.issues 
        SET votes_count = votes_count + (CASE WHEN NEW.vote_type = 'up' THEN 1 ELSE -1 END)
        WHERE id = NEW.issue_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE public.issues 
        SET votes_count = votes_count - (CASE WHEN OLD.vote_type = 'up' THEN 1 ELSE -1 END)
        WHERE id = OLD.issue_id;
    ELSIF TG_OP = 'UPDATE' THEN
        UPDATE public.issues 
        SET votes_count = votes_count - (CASE WHEN OLD.vote_type = 'up' THEN 1 ELSE -1 END) + (CASE WHEN NEW.vote_type = 'up' THEN 1 ELSE -1 END)
        WHERE id = NEW.issue_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- Function to update user stats on issue creation
CREATE OR REPLACE FUNCTION update_user_stats_on_issue()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.user_stats (user_id, issues_reported)
        VALUES (NEW.user_id, 1)
        ON CONFLICT (user_id) 
        DO UPDATE SET 
            issues_reported = user_stats.issues_reported + 1,
            updated_at = NOW();
    END IF;
    
    IF TG_OP = 'UPDATE' AND OLD.status != 'resolved' AND NEW.status = 'resolved' THEN
        UPDATE public.user_stats
        SET 
            issues_resolved = issues_resolved + 1,
            updated_at = NOW()
        WHERE user_id = NEW.user_id;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Function to award points
CREATE OR REPLACE FUNCTION award_points(
    p_user_id UUID,
    p_points INTEGER,
    p_action_type TEXT,
    p_description TEXT DEFAULT NULL,
    p_reference_id UUID DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
    -- Add points to user profile
    UPDATE public.profiles
    SET 
        points = points + p_points,
        level = FLOOR((points + p_points) / 100) + 1
    WHERE id = p_user_id;
    
    -- Log points history
    INSERT INTO public.points_history (user_id, points, action_type, description, reference_id)
    VALUES (p_user_id, p_points, p_action_type, p_description, p_reference_id);
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- TRIGGERS
-- ============================================

-- Updated_at triggers
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_issues_updated_at BEFORE UPDATE ON public.issues
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_comments_updated_at BEFORE UPDATE ON public.comments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Issue search vector trigger
CREATE TRIGGER update_issues_search_trigger BEFORE INSERT OR UPDATE ON public.issues
    FOR EACH ROW EXECUTE FUNCTION update_issue_search_vector();

-- Location point trigger
CREATE TRIGGER update_issues_location_trigger BEFORE INSERT OR UPDATE ON public.issues
    FOR EACH ROW EXECUTE FUNCTION update_location_point();

-- Comments count triggers
CREATE TRIGGER increment_comments_trigger AFTER INSERT ON public.comments
    FOR EACH ROW EXECUTE FUNCTION increment_issue_comments();

CREATE TRIGGER decrement_comments_trigger AFTER DELETE ON public.comments
    FOR EACH ROW EXECUTE FUNCTION decrement_issue_comments();

-- Votes count triggers
CREATE TRIGGER issue_votes_trigger AFTER INSERT OR UPDATE OR DELETE ON public.issue_votes
    FOR EACH ROW EXECUTE FUNCTION update_issue_votes_count();

-- User stats trigger
CREATE TRIGGER user_stats_issue_trigger AFTER INSERT OR UPDATE ON public.issues
    FOR EACH ROW EXECUTE FUNCTION update_user_stats_on_issue();

-- ============================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issue_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issue_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comment_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.issue_followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.points_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_stats ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "Public profiles are viewable by everyone" ON public.profiles
    FOR SELECT USING (true);

CREATE POLICY "Users can insert their own profile" ON public.profiles
    FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile" ON public.profiles
    FOR UPDATE USING (auth.uid() = id);

-- User stats policies
CREATE POLICY "User stats viewable by everyone" ON public.user_stats
    FOR SELECT USING (true);

-- Categories policies
CREATE POLICY "Categories viewable by everyone" ON public.categories
    FOR SELECT USING (is_active = true);

CREATE POLICY "Only admins can manage categories" ON public.categories
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'moderator')
        )
    );

-- Issues policies
CREATE POLICY "Issues viewable by everyone" ON public.issues
    FOR SELECT USING (NOT is_archived);

CREATE POLICY "Authenticated users can create issues" ON public.issues
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own issues" ON public.issues
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Admins and officials can update any issue" ON public.issues
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'moderator', 'official')
        )
    );

-- Issue updates policies
CREATE POLICY "Issue updates viewable by everyone" ON public.issue_updates
    FOR SELECT USING (true);

CREATE POLICY "Authenticated users can create issue updates" ON public.issue_updates
    FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Comments policies
CREATE POLICY "Comments viewable by everyone" ON public.comments
    FOR SELECT USING (true);

CREATE POLICY "Authenticated users can create comments" ON public.comments
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own comments" ON public.comments
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own comments" ON public.comments
    FOR DELETE USING (auth.uid() = user_id);

-- Votes policies
CREATE POLICY "Votes viewable by everyone" ON public.issue_votes
    FOR SELECT USING (true);

CREATE POLICY "Authenticated users can vote" ON public.issue_votes
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own votes" ON public.issue_votes
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own votes" ON public.issue_votes
    FOR DELETE USING (auth.uid() = user_id);

-- Comment votes policies
CREATE POLICY "Comment votes viewable by everyone" ON public.comment_votes
    FOR SELECT USING (true);

CREATE POLICY "Authenticated users can vote on comments" ON public.comment_votes
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own comment votes" ON public.comment_votes
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own comment votes" ON public.comment_votes
    FOR DELETE USING (auth.uid() = user_id);

-- Followers policies
CREATE POLICY "Issue followers viewable by everyone" ON public.issue_followers
    FOR SELECT USING (true);

CREATE POLICY "Authenticated users can follow issues" ON public.issue_followers
    FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can unfollow issues" ON public.issue_followers
    FOR DELETE USING (auth.uid() = user_id);

-- User follows policies
CREATE POLICY "User follows viewable by everyone" ON public.user_follows
    FOR SELECT USING (true);

CREATE POLICY "Authenticated users can follow others" ON public.user_follows
    FOR INSERT WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "Users can unfollow others" ON public.user_follows
    FOR DELETE USING (auth.uid() = follower_id);

-- Notifications policies
CREATE POLICY "Users can view own notifications" ON public.notifications
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can update own notifications" ON public.notifications
    FOR UPDATE USING (auth.uid() = user_id);

-- Achievements policies
CREATE POLICY "Achievements viewable by everyone" ON public.achievements
    FOR SELECT USING (is_active = true);

CREATE POLICY "User achievements viewable by everyone" ON public.user_achievements
    FOR SELECT USING (true);

-- Points history policies
CREATE POLICY "Users can view own points history" ON public.points_history
    FOR SELECT USING (auth.uid() = user_id);

-- Content reports policies
CREATE POLICY "Users can view own reports" ON public.content_reports
    FOR SELECT USING (auth.uid() = reporter_id);

CREATE POLICY "Authenticated users can create reports" ON public.content_reports
    FOR INSERT WITH CHECK (auth.uid() = reporter_id);

CREATE POLICY "Moderators can view all reports" ON public.content_reports
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role IN ('admin', 'moderator')
        )
    );

-- Daily stats policies
CREATE POLICY "Daily stats viewable by everyone" ON public.daily_stats
    FOR SELECT USING (true);

-- ============================================
-- SEED DATA
-- ============================================

-- Insert default categories
INSERT INTO public.categories (name, slug, description, icon, color, display_order) VALUES
('Infrastructure', 'infrastructure', 'Roads, bridges, public buildings', '🏗️', '#3B82F6', 1),
('Water Supply', 'water-supply', 'Water availability, quality, drainage', '💧', '#06B6D4', 2),
('Sanitation', 'sanitation', 'Garbage collection, cleanliness, waste management', '🗑️', '#10B981', 3),
('Street Lighting', 'street-lighting', 'Street lights, public lighting', '💡', '#F59E0B', 4),
('Traffic', 'traffic', 'Traffic signals, congestion, parking', '🚦', '#EF4444', 5),
('Parks & Gardens', 'parks-gardens', 'Public parks, gardens, green spaces', '🌳', '#22C55E', 6),
('Public Safety', 'public-safety', 'Crime, safety concerns, security', '🚨', '#DC2626', 7),
('Healthcare', 'healthcare', 'Public health, hospitals, medical facilities', '🏥', '#EC4899', 8),
('Education', 'education', 'Schools, educational facilities', '🎓', '#8B5CF6', 9),
('Noise Pollution', 'noise-pollution', 'Excessive noise, sound pollution', '🔊', '#F97316', 10),
('Air Quality', 'air-quality', 'Air pollution, environmental concerns', '🌫️', '#64748B', 11),
('Other', 'other', 'Other civic issues', '📋', '#6B7280', 12)
ON CONFLICT (slug) DO NOTHING;

-- Insert default achievements
INSERT INTO public.achievements (name, description, icon, points, category, requirement) VALUES
('First Report', 'Submit your first civic issue', '🎯', 10, 'reporting', '{"issues_count": 1}'),
('Active Reporter', 'Submit 10 civic issues', '📝', 50, 'reporting', '{"issues_count": 10}'),
('Super Reporter', 'Submit 50 civic issues', '⭐', 200, 'reporting', '{"issues_count": 50}'),
('Community Helper', 'Receive 50 votes on your issues', '🤝', 75, 'engagement', '{"votes_received": 50}'),
('Problem Solver', 'Have 5 issues resolved', '✅', 100, 'impact', '{"resolved_count": 5}'),
('Change Maker', 'Have 25 issues resolved', '🏆', 500, 'impact', '{"resolved_count": 25}'),
('Engaged Citizen', 'Comment on 20 different issues', '💬', 40, 'community', '{"comments_count": 20}'),
('Popular Reporter', 'Get 100 followers', '👥', 150, 'community', '{"followers_count": 100}'),
('Early Adopter', 'One of the first 100 users', '🚀', 50, 'special', '{"user_number": 100}'),
('Verified Reporter', 'Get verified status', '✓', 100, 'special', '{"is_verified": true}')
ON CONFLICT (name) DO NOTHING;

-- ============================================
-- UTILITY FUNCTIONS FOR API
-- ============================================

-- Function to get nearby issues
CREATE OR REPLACE FUNCTION get_nearby_issues(
    lat DECIMAL,
    lng DECIMAL,
    radius_meters INTEGER DEFAULT 5000,
    issue_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    id UUID,
    title TEXT,
    category_id UUID,
    status TEXT,
    distance_meters DOUBLE PRECISION
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        i.id,
        i.title,
        i.category_id,
        i.status,
        ST_Distance(
            i.location_point,
            ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
        ) as distance_meters
    FROM public.issues i
    WHERE 
        i.location_point IS NOT NULL
        AND NOT i.is_archived
        AND ST_DWithin(
            i.location_point,
            ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography,
            radius_meters
        )
    ORDER BY distance_meters
    LIMIT issue_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to search issues
CREATE OR REPLACE FUNCTION search_issues(
    search_query TEXT,
    issue_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    id UUID,
    title TEXT,
    description TEXT,
    rank REAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        i.id,
        i.title,
        i.description,
        ts_rank(i.search_vector, websearch_to_tsquery('english', search_query)) as rank
    FROM public.issues i
    WHERE 
        i.search_vector @@ websearch_to_tsquery('english', search_query)
        AND NOT i.is_archived
    ORDER BY rank DESC
    LIMIT issue_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get leaderboard
CREATE OR REPLACE FUNCTION get_leaderboard(
    period TEXT DEFAULT 'all_time',
    limit_count INTEGER DEFAULT 10
)
RETURNS TABLE (
    user_id UUID,
    full_name TEXT,
    username TEXT,
    avatar_url TEXT,
    points INTEGER,
    level INTEGER,
    issues_reported INTEGER,
    issues_resolved INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        p.id,
        p.full_name,
        p.username,
        p.avatar_url,
        p.points,
        p.level,
        COALESCE(us.issues_reported, 0),
        COALESCE(us.issues_resolved, 0)
    FROM public.profiles p
    LEFT JOIN public.user_stats us ON us.user_id = p.id
    WHERE p.is_active = true
    ORDER BY p.points DESC
    LIMIT limit_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- GRANT PERMISSIONS
-- ============================================

-- Grant usage on schema
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Grant permissions on tables
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;

-- Grant permissions on sequences
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Grant execute on functions
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- ============================================
-- COMMENTS
-- ============================================

COMMENT ON TABLE public.profiles IS 'User profiles extending Supabase auth';
COMMENT ON TABLE public.issues IS 'Main civic issues/reports table';
COMMENT ON TABLE public.categories IS 'Issue categories/types';
COMMENT ON TABLE public.comments IS 'Comments on issues';
COMMENT ON TABLE public.notifications IS 'User notifications';
COMMENT ON TABLE public.achievements IS 'Gamification achievements/badges';

-- Schema creation complete
