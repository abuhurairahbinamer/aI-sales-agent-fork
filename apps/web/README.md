### AI Sales Agent – Inbox Improvements & Mobile Responsiveness

### 1. Inbox Improvements
- Replaced the old email synchronization warning with a structured four-step mailbox setup guide.
- Added a **Go to Integrations** button for Owners and Admins.
- Added permission guidance for Members.
- Added reconnect guidance for broken mailbox connections.
- Preserved the existing success message for connected mailboxes.
- Improved loading behavior to prevent unnecessary UI flashing.

### 2. App-Wide CSS & Responsive Improvements
- Improved responsive layouts across the entire application for mobile, tablet, and desktop.
- Optimized spacing, typography, buttons, tables, cards, dialogs, and navigation.
- Eliminated unwanted horizontal scrolling.
- Improved mobile viewport handling and input accessibility.
- Added responsive conversation navigation in Inbox.
- Improved paragraph alignment and automatic text hyphenation.
- Preserved existing desktop layouts while introducing mobile-specific styling.
- Added mobile-friendly layouts for Leads, Connections, Team, Activity, Settings, Analytics, Opportunities, and LinkedIn.

### 3. New Reusable Component
- Created `src/components/ui/scrollable-tablist.tsx`.
- Implemented horizontally scrollable tabs with directional arrow hints.
- Integrated into Settings, Activity, and LinkedIn navigation.
- Added overflow detection and reduced-motion support.

### 4. LinkedIn Module Improvements
- Improved mobile layout of the Content workflow steps.
- Optimized Connections action buttons.
- Improved content reminders and posted-content action layouts.
- Updated LinkedIn tab navigation and page header alignment.

### 5. Settings, Analytics & Activity
- Improved mobile layouts across Profile, Team, and Notifications settings.
- Optimized team member table and account management actions.
- Improved Analytics and Activity page controls and navigation.
