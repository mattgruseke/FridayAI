"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/client';
import MembershipCard from '../components/MembershipCard';
import PartnerCard from '../components/PartnerCard';
import { useTheme } from '@/hooks/useTheme';
import type { Intake } from '../api/client';
import { formatAnswer, HOME_MANAGER_AGENT, isAnswered, TIER_A, TIER_B } from '@/config/homeManagerIntake';
import type { Question } from '@/config/homeManagerIntake';

const Profile = () => {
    const { user, userProfile, isAdmin, fullName, refreshProfile } = useAuth();
    const [editingName, setEditingName] = useState(false);
    const [nameInput, setNameInput] = useState(fullName);
    const [nameSaving, setNameSaving] = useState(false);
    const [homeIntake, setHomeIntake] = useState<Intake | null | undefined>(undefined);
    const { darkMode, setDarkMode, accent, setAccent, accents, saveFailed } = useTheme();

    useEffect(() => {
        api.intake.get(HOME_MANAGER_AGENT).then(setHomeIntake).catch(() => setHomeIntake(null));
    }, []);

    const answered = (q: Question) => isAnswered(q, homeIntake?.answers);

    const displayName = fullName || user?.email?.split('@')[0] || 'user';
    const initials = displayName.slice(0, 2).toUpperCase();

    async function handleSaveName() {
        if (!user || !nameInput.trim()) return;
        setNameSaving(true);
        await api.profile.update({ full_name: nameInput.trim() });
        // Clears the "welcome" notification seeded at signup (supabase/schema.sql).
        await api.notifications.completeByType("welcome").catch(() => {});
        await refreshProfile();
        setNameSaving(false);
        setEditingName(false);
    }

    function handleEditName() {
        setNameInput(fullName);
        setEditingName(true);
    }

    return (
        <div className="profile-page">
            <MembershipCard />
            <div className="profile-card">
                <div className="profile-avatar">
                    {initials}
                </div>
                <h1 className="profile-name">{displayName}</h1>
                {isAdmin && <span className="profile-admin-badge">Admin</span>}

                <div className="profile-info">
                    <div className="profile-row">
                        <span className="profile-label">Name</span>
                        {editingName ? (
                            <div className="profile-name-edit">
                                <input
                                    className="profile-name-input"
                                    type="text"
                                    value={nameInput}
                                    onChange={(e) => setNameInput(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === "Enter") handleSaveName(); if (e.key === "Escape") setEditingName(false); }}
                                    autoFocus
                                />
                                <button className="profile-configure-btn" onClick={handleSaveName} disabled={nameSaving || !nameInput.trim()}>
                                    {nameSaving ? "Saving..." : "Save"}
                                </button>
                                <button className="profile-configure-btn" onClick={() => setEditingName(false)}>Cancel</button>
                            </div>
                        ) : (
                            <span className="profile-value profile-value--editable" onClick={handleEditName}>
                                {fullName || <span style={{ color: "#aaa", fontStyle: "italic" }}>Not set</span>}
                                <span className="profile-edit-hint">edit</span>
                            </span>
                        )}
                    </div>
                    <div className="profile-row">
                        <span className="profile-label">Email</span>
                        <span className="profile-value">{user?.email}</span>
                    </div>
                    <div className="profile-row">
                        <span className="profile-label">Member since</span>
                        <span className="profile-value">
                            {user?.created_at
                                ? new Date(user.created_at).toLocaleDateString()
                                : 'Unknown'}
                        </span>
                    </div>
                    {userProfile?.invite_code_used && (
                        <div className="profile-row">
                            <span className="profile-label">Invite code</span>
                            <span className="profile-value">{userProfile.invite_code_used}</span>
                        </div>
                    )}
                </div>
            </div>

            <PartnerCard />

            <div className="profile-card profile-card--wide">
                <div className="profile-section-header">
                    <h2 className="profile-section-title">Household setup</h2>
                    <Link href="/setup" className="profile-configure-btn">Edit answers</Link>
                </div>
                <p className="partner-text">
                    Who&apos;s at home, where you each work, the kids&apos; normal day, and the house. Your weeks and upkeep
                    fill in from these.
                </p>
            </div>

            <div className="profile-card profile-card--wide">
                <div className="profile-section-header">
                    <h2 className="profile-section-title">Home</h2>
                    <Link href="/intake" className="profile-configure-btn">
                        {homeIntake ? 'Edit answers' : 'Start intake'}
                    </Link>
                </div>

                {homeIntake === undefined ? (
                    <p className="profile-empty">Loading…</p>
                ) : homeIntake === null ? (
                    <p className="profile-empty">
                        You haven&apos;t filled in the Home Manager intake yet.
                    </p>
                ) : (
                    <div className="profile-info">
                        {TIER_A.slice(0, 5).filter(answered).map((q) => (
                            <div key={q.field} className="profile-row">
                                <span className="profile-label">{q.short}</span>
                                <span className="profile-value">
                                    {formatAnswer(q, homeIntake.answers)}
                                </span>
                            </div>
                        ))}
                        {homeIntake.known_providers.length > 0 && (
                            <div className="profile-row">
                                <span className="profile-label">Providers</span>
                                <span className="profile-value profile-value--list">
                                    {homeIntake.known_providers.map((p, i) => (
                                        <span key={i}>
                                            {p.name}
                                            {p.category && <span className="profile-sub"> · {p.category}</span>}
                                        </span>
                                    ))}
                                </span>
                            </div>
                        )}
                        {[...TIER_A.slice(5), ...TIER_B].filter(answered).map((q) => (
                            <div key={q.field} className="profile-row">
                                <span className="profile-label">{q.short}</span>
                                <span className="profile-value">
                                    {formatAnswer(q, homeIntake.answers)}
                                </span>
                            </div>
                        ))}
                        <p className="profile-footnote">
                            Last updated {new Date(homeIntake.updated_at).toLocaleString()}
                        </p>
                    </div>
                )}
            </div>
            <div className="profile-card profile-card--wide">
                <div className="profile-section-header">
                    <h2 className="profile-section-title">Appearance</h2>
                </div>
                <div className="profile-info">
                    <div className="profile-row">
                        <span className="profile-label">Dark mode</span>
                        <span className="profile-value">
                            <button
                                type="button"
                                className={`theme-toggle ${darkMode ? 'theme-toggle--on' : ''}`}
                                onClick={() => setDarkMode(!darkMode)}
                                role="switch"
                                aria-checked={darkMode}
                                aria-label="Dark mode"
                            >
                                <span className="theme-toggle__thumb" />
                            </button>
                        </span>
                    </div>
                    <div className="profile-row">
                        <span className="profile-label">Accent color</span>
                        <span className="profile-value profile-swatches">
                            {accents.map((theme) => (
                                <button
                                    key={theme.id}
                                    type="button"
                                    className={`color-swatch ${accent === theme.id ? 'color-swatch--active' : ''}`}
                                    style={{ background: theme.hex }}
                                    onClick={() => setAccent(theme.id)}
                                    title={theme.label}
                                    aria-label={theme.label}
                                    aria-pressed={accent === theme.id}
                                />
                            ))}
                        </span>
                    </div>
                    <p className="profile-footnote">
                        {saveFailed
                            ? "Couldn't save this to your account, so it only applies on this device for now."
                            : "Saved to your account: every page and every device you sign in on uses it."}
                    </p>
                </div>
            </div>
        </div>
    );
};

export default Profile;