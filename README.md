# Dish Harmony

Dish Harmony is a restaurant decision support app that helps users choose better meals based on their health profile, food preferences, and current meal context.

The app is designed for the moment when a user is at or considering a restaurant and does not want to scan the full menu. Dish Harmony identifies the restaurant, gathers available menu or dish evidence, ranks orderable items against the user's profile, and presents three recommended picks with plain-language explanations.

The app can be best tested at the following link: https://dishharmony.live/

## Project Overview

Dish Harmony combines structured user input, restaurant search, menu and dish discovery, fallback data sources, and AI-generated explanations.

The core user flow is:

1. A user signs in or creates an account.
2. A first-time user completes a guided health and taste questionnaire.
3. The user searches for a restaurant.
4. The app identifies the restaurant through Google Places.
5. The backend gathers menu or dish candidates from available sources.
6. The recommendation engine ranks candidates against the user profile.
7. Sage, the app's AI assistant, explains the top three choices.
8. The user can save recommendations or ask Sage follow-up questions.

## Core Features

### User onboarding

New users complete a multi-step questionnaire that collects health goals, dietary restrictions, allergies, preferences, taste profile, and meal-related inputs. This profile is used to personalize restaurant recommendations.

The onboarding flow also introduces Sage, the app's AI guide. Sage helps explain recommendations and can answer food or restaurant-related questions inside the app.

### Restaurant search

Restaurant search uses Google Places autocomplete to help identify the intended restaurant and location. This gives the backend a structured restaurant identity, including the place ID, name, address, website, and rating when available.

### Menu and dish discovery

Dish Harmony does not rely on a single menu source. Restaurant websites are often difficult to parse because menus may be JavaScript-rendered, PDF-based, hidden inside ordering widgets, blocked by bot protection, or split across multiple pages.

The backend uses a layered discovery approach:

1. Official restaurant website or menu page
2. Official PDF menus when available
3. Official ordering or menu-related pages
4. Search-evidence fallback for restaurant-specific dish mentions
5. MenuStat fallback for known chain restaurants
6. Graceful empty state when reliable dish candidates cannot be found

The app is designed to avoid fabricating menu items. When the backend cannot find enough reliable dish candidates, it returns an honest empty state rather than inventing recommendations.

### MenuStat chain fallback

The app includes a MenuStat-based fallback path for chain restaurants. MenuStat is used as a deterministic backup source when live menu discovery fails.

MenuStat is not treated as live or perfect. It is used as a medium-confidence fallback source, especially for chain restaurants with JavaScript-heavy or blocked menu pages.

MenuStat fallback items are filtered so that sides, sauces, drinks, toppings, desserts, and isolated components are not treated as default Top 3 meal recommendations.

### Recommendation ranking

The recommendation engine applies user-specific logic to rank candidate dishes. It considers:

1. Allergies and hard dietary restrictions
2. Primary health goal
3. Dietary preferences
4. Meal context
5. Hunger level
6. Taste profile
7. Item role
8. Source confidence
9. Review or popularity support when available

Candidate items are also classified by role, such as `main_meal`, `small_plate`, `side`, `sauce`, `dessert`, `beverage`, `add_on`, or `unknown`.

This helps the app prioritize full meal items over sides, sauces, drinks, and add-ons in the default Top 3 flow.

### Diversity pass

The app includes a diversity pass to avoid returning three near-duplicate recommendations. For example, if multiple items share the same base dish but differ only by side choice, the app should select the strongest version once and then recommend meaningfully different options.

### AI explanations

Sage helps generate user-facing explanations for selected recommendations. The AI is used to explain why an item fits the user, what to watch out for, and how to modify the order.

Sage should not invent menu item names. Dish names should come from evidence-backed candidates. The AI is used primarily for explanation, reasoning support, and chat.

### Ask Sage

The Ask Sage tab provides a conversational assistant experience. Users can ask food-related questions, compare restaurant options, refine meal preferences, or get help thinking through what to order.

### Saved restaurants

Users can save restaurant recommendations and return to them later. Saved restaurant detail pages preserve the selected restaurant and its recommendation cards.

## Technical Architecture

Dish Harmony is built as a React, TypeScript, Vite, and Supabase application.

### Frontend

The frontend lives primarily in `src`.

Key folders include:

#### `src/pages`

Contains route-level pages such as the welcome screen, onboarding, home page, loading screens, recommendation page, saved restaurant pages, and assistant page.

#### `src/components`

Contains reusable UI components, including recommendation cards, navigation, progress bars, route protection, error boundaries, and shared layout components.

#### `src/components/brand`

Contains branded UI components such as animated buttons, page transitions, background treatments, loaders, wordmark/logo components, and Dish Harmony-specific visual elements.

#### `src/services`

Contains frontend service logic for AI calls, recommendation ranking, and local or Supabase-backed storage.

#### `src/state`

Contains app-level state management, including active restaurant, current recommendations, meal context, and run tracing.

#### `src/types`

Contains shared domain types used across the application.

#### `src/assets`

Contains Dish Harmony brand assets, including logo marks, wordmarks, submarks, and background images.

### Supabase

Supabase is used for authentication, database storage, and Edge Functions.

Key folders include:

#### `supabase/functions/fetch-menu`

Responsible for restaurant identity resolution, menu and dish discovery, MenuStat fallback lookup, source confidence, dish validation, role classification, and returning menu candidates.

#### `supabase/functions/recommend`

Responsible for generating AI-assisted recommendation explanations from ranked candidates.

#### `supabase/functions/assistant`

Powers the Ask Sage assistant experience.

#### `supabase/functions/places-autocomplete`

Provides authenticated Google Places autocomplete for restaurant search.

#### `supabase/migrations`

Contains database migrations for project tables and supporting schema.

## Important Data Flow

The primary recommendation flow works like this:

1. The user selects a restaurant.
2. The frontend starts a new search run and generates a run ID.
3. `places-autocomplete` and Google Places identify the restaurant.
4. `fetch-menu` attempts to gather official menu or dish evidence.
5. If live discovery fails, MenuStat may be used as a chain fallback.
6. Menu items are validated and classified.
7. The frontend recommendation engine ranks safe candidates against the user profile.
8. The `recommend` Edge Function generates explanation text for the selected Top 3.
9. The frontend renders the recommendation cards.
10. The run ID helps prevent stale responses from older searches from overwriting current results.

## Run Tracing and Stale Response Protection

The app includes run tracing to reduce stale or mismatched results.

Each restaurant search receives a `runId`. That ID is passed through the fetch-menu response, recommendation request, recommendation response, frontend state update, and card render.

This helps verify that the Top 3 shown in the UI belongs to the current restaurant search and not a previous asynchronous request.

Relevant trace logs include:

```text
[DISH_TRACE:SEARCH_START]
[DISH_TRACE:FETCH_MENU_RESPONSE]
[DISH_TRACE:RANKED_ITEMS]
[DISH_TRACE:RECOMMEND_REQUEST]
[DISH_TRACE:RECOMMEND_RESPONSE]
[DISH_TRACE:UI_STATE_SET]
[DISH_TRACE:CARD_RENDER]
[DISH_TRACE:STALE_RESPONSE_IGNORED]
```

## Environment Variables

The app expects several environment variables to be configured through Supabase and the frontend environment.

Common variables include:

```text
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
GOOGLE_PLACES_API_KEY
FIRECRAWL_API_KEY
```

Additional AI provider keys may be required depending on the deployed configuration.

Never commit service role keys or private API keys to the repository.

## Local Development

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Run tests:

```bash
npm run test
```

Run linting:

```bash
npm run lint
```

Build for production:

```bash
npm run build
```

## Supabase Edge Functions

Supabase Edge Functions are located in:

```text
supabase/functions
```

The main functions are:

### `fetch-menu`

Discovers restaurant menu or dish candidates.

### `recommend`

Generates AI-assisted explanation text for selected recommendations.

### `assistant`

Handles Ask Sage chat behavior.

### `places-autocomplete`

Handles restaurant autocomplete through Google Places.

## Known Limitations

Dish Harmony is a prototype and still has important limitations.

1. Some restaurant websites are JavaScript-rendered or protected from scraping.
2. Firecrawl may time out or return limited content for some restaurants.
3. MenuStat data is historical and may not reflect current menus.
4. Local restaurants may have inconsistent or unavailable menu sources.
5. Review data is limited and should be treated as supporting evidence, not a complete popularity dataset.
6. Dish role classification is heuristic and may need future refinement.
7. Some restaurant menus vary by location, time of day, or season.
8. The app should not be treated as medical advice.

## Future Improvements

Potential next steps include:

1. Better official menu extraction for JavaScript-heavy pages
2. Expanded curated fallback data for common chains
3. Improved source confidence scoring
4. More robust PDF menu parsing
5. Better distinction between full meals, sides, add-ons, drinks, and desserts
6. Stronger nutrition data enrichment
7. Clearer user-facing source transparency
8. More advanced Ask Sage follow-up behavior
9. Additional testing across local restaurants and national chains
10. More detailed accessibility and responsive design review

## Project Status

Dish Harmony currently functions as a working proof-of-concept prototype. It demonstrates the core app flow, user onboarding, restaurant search, dish discovery, personalized ranking, AI-generated explanations, saved recommendations, and a conversational assistant experience.

The current version is intended for demonstration, testing, and iteration rather than production use.
