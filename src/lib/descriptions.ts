/**
 * Hand-written, LLM-facing descriptions for each API tool. These are the primary
 * signal an agent uses to pick the right OWN tool, so they are curated rather than
 * auto-generated. `summary` says what the API does; `whenToUse` disambiguates it
 * from similar tools. APIs without an entry fall back to the manifest title/description.
 */
export interface ApiHint {
  summary: string;
  whenToUse?: string;
}

export const descriptions: Record<string, ApiHint> = {
  // Search & discovery
  realtime_web_search: {
    summary:
      "Real-time Google web search (SERP). Organic results, knowledge panels, AI Overviews and AI Mode answers for any query.",
    whenToUse:
      "Use for general web/Google searches. For news specifically use realtime_news_data; for autocomplete suggestions use web_search_autocomplete; for Bing results use realtime_bing_search_data.",
  },
  realtime_bing_search_data: {
    summary:
      "Microsoft Bing search results: web, news, images, videos, shopping (with full product details and every store's offer) and maps places.",
    whenToUse: "Use when Bing results are wanted. For Google results use realtime_web_search and the other Google tools.",
  },
  realtime_news_data: {
    summary:
      "Google News data: search news, top and topic headlines, by-section and local headlines, and full-story coverage.",
    whenToUse:
      "Use for structured Google News (headlines, topics, coverage). For a flat news search across outlets use real_time_news_search; for general web results use realtime_web_search.",
  },
  real_time_news_search: {
    summary: "Flat news article search across many outlets for a keyword query.",
    whenToUse: "Use for a simple article keyword search. For Google News structure (topics, headlines) use realtime_news_data.",
  },
  realtime_forums_search: {
    summary: "Search discussion forums and community threads (Reddit and similar) for a query.",
  },
  web_search_autocomplete: {
    summary: "Google search autocomplete / query suggestions for a partial query.",
  },
  realtime_image_search: {
    summary: "Google Images search with filters (size, color, type, license) and full image metadata.",
    whenToUse: "Use to find images by keyword. To search BY an image (find where it appears) use reverse_image_search or realtime_lens_data.",
  },
  reverse_image_search: {
    summary: "Reverse image search: give an image URL, find visually matching and related images across the web.",
  },
  realtime_lens_data: {
    summary: "Google Lens on an image URL: visual matches, exact matches, object detection and OCR text extraction.",
    whenToUse: "Use for deep visual analysis of an image (objects, text, exact product matches). For simple reverse lookup use reverse_image_search.",
  },
  real_time_video_search: {
    summary: "Search videos across YouTube, Vimeo, TikTok and the web for a query.",
    whenToUse: "Use for full-length videos. For short-form clips use realtime_shorts_search.",
  },
  realtime_shorts_search: {
    summary: "Search short-form videos (YouTube Shorts and similar) for a query.",
  },
  ai_overviews: {
    summary: "Fetch Google's AI Overview answer block for a search query.",
  },
  google_ai_mode: {
    summary: "Fetch Google's AI Mode conversational answer for a query.",
  },
  social_links_search: {
    summary: "Find social media profile links (Instagram, LinkedIn, X, Facebook, TikTok, YouTube and more) for a query, domain or brand.",
  },

  // Local & maps
  local_business_data: {
    summary:
      "Google Maps business and place data: search businesses, search by area/coordinates/nearby, plus full details, reviews, photos, posts, autocomplete and reverse geocoding. Includes contact info where available.",
    whenToUse:
      "The primary tool for live local business and place lookups (Google Maps source). To build a dataset of every business matching a query or area, use local_business_database. For Yelp use yelp_business_data; for Tripadvisor hotels, restaurants and attractions use realtime_tripadvisor_data; for Trustpilot reviews use trustpilot_company_and_reviews.",
  },
  local_business_database: {
    summary:
      "Searchable database of Google Maps business listings worldwide, refreshed every 30 days: query by name, category, address, city, ZIP, state, country or phone, or search inside a bounding box or radius (full business records with extended_details), plus a business's reviews and photos.",
    whenToUse:
      "Use to build business datasets and lead lists: it returns every listing matching the filters, cost-effectively. For a live, up-to-the-minute Google Maps lookup use local_business_data.",
  },
  yelp_business_data: {
    summary: "Yelp business search, business details, and Yelp reviews.",
    whenToUse:
      "Use for Yelp specifically. For Tripadvisor hotels, restaurants and attractions use realtime_tripadvisor_data; for Google Maps businesses use local_business_data.",
  },
  realtime_tripadvisor_data: {
    summary:
      "Tripadvisor travel data: search cities, hotels, restaurants and attractions by name, list a city's hotels, restaurants or things to do (ratings, ranking, prices, cuisines, Travelers' Choice), plus a location's full details, photos and traveler reviews with owner responses.",
    whenToUse:
      "Use for Tripadvisor specifically (hotels, restaurants, attractions). For Yelp use yelp_business_data; for Google Maps businesses use local_business_data.",
  },
  trustpilot_company_and_reviews: {
    summary: "Trustpilot company search, company details, reviews, and category company listings.",
  },
  local_rank_tracker: {
    summary: "Track a business's local search ranking across a geographic grid of coordinates (local SEO rank grid).",
  },
  driving_directions: {
    summary: "Turn-by-turn driving directions and route details between origin and destination.",
  },
  waze: {
    summary: "Waze data: traffic alerts and jams, driving directions, venue lookup, and place autocomplete.",
  },
  google_maps_traffic_alerts: {
    summary: "Live Google Maps traffic incidents (accidents, construction, road closures, slowdowns) with type and coordinates inside a map area.",
    whenToUse: "For Waze driver-reported alerts, jams and police reports use waze.",
  },
  ev_charge_finder: {
    summary: "Find EV charging stations by location name or by coordinates, with connector and availability details.",
  },

  // Jobs & companies
  jsearch: {
    summary:
      "Job search aggregated from Google for Jobs (LinkedIn, Indeed, Glassdoor and more): search jobs, job details, and estimated salaries.",
    whenToUse:
      "Use to find job postings across all job sites. For one job site use realtime_linkedin_data, realtime_indeed_data, realtime_ziprecruiter_data or realtime_monster_data. For salary data only use job_salary_data; for company reviews/ratings use realtime_glassdoor_data.",
  },
  realtime_linkedin_data: {
    summary: "LinkedIn job postings: job search with filters (up to 10 job titles in one query combined with OR, each title billed per page), every open job at one or more companies, and full job details.",
    whenToUse: "Use for LinkedIn jobs specifically. For jobs across all sites use jsearch.",
  },
  realtime_indeed_data: {
    summary: "Indeed jobs: job search with filters, full job details for up to 20 jobs per call, and a company's employee reviews and ratings.",
    whenToUse: "Use for Indeed jobs specifically. For jobs across all sites use jsearch.",
  },
  realtime_ziprecruiter_data: {
    summary: "ZipRecruiter jobs (United States and Canada): job search with filters, full job details, and ZipRecruiter's salary estimates for a job title.",
    whenToUse: "Use for ZipRecruiter jobs specifically. For jobs across all sites use jsearch.",
  },
  realtime_monster_data: {
    summary: "Monster jobs: job search with filters, full job details, and every open job at one or more employers.",
    whenToUse: "Use for Monster jobs specifically. For jobs across all sites use jsearch.",
  },
  job_salary_data: {
    summary: "Estimated salary ranges for a job title and location, and company-specific job salaries.",
  },
  realtime_glassdoor_data: {
    summary: "Glassdoor company data: company search, overview, reviews, salaries, interviews and jobs.",
  },

  // Commerce & product
  realtime_amazon_data: {
    summary:
      "Amazon product data: search, products by category, product details/offers/reviews, best sellers, deals, seller and influencer data, ASIN-to-GTIN and more.",
    whenToUse: "Use for Amazon specifically. For multi-retailer Google Shopping use realtime_product_search; for Walmart/Target/eBay/AliExpress/Costco/Best Buy/Wayfair/Home Depot/Lowe's use their dedicated tools.",
  },
  realtime_product_search: {
    summary:
      "Google Shopping product search across retailers: search, product details, offers (price comparison), reviews and price history.",
    whenToUse: "Use for cross-retailer product/price comparison. For a single retailer use realtime_amazon_data, real_time_walmart_data, etc.",
  },
  real_time_walmart_data: {
    summary: "Walmart product search, products by category, product details, offers and reviews.",
    whenToUse: "Use for Walmart specifically. For Target use realtime_target_data; for Best Buy use realtime_bestbuy_data.",
  },
  realtime_target_data: {
    summary:
      "Target product data: search, products by category, product details by TCIN (prices, variants, availability, specifications), product reviews, a store locator by US ZIP code, and store details.",
    whenToUse:
      "Use for Target specifically. For Walmart use real_time_walmart_data; for Best Buy use realtime_bestbuy_data; for cross-retailer comparison use realtime_product_search.",
  },
  real_time_ebay_data: {
    summary: "eBay product search, products by category, product details and seller feedback across eBay domains.",
  },
  realtime_aliexpress_data: {
    summary:
      "AliExpress product data: search with price, shipping and Choice filters, product details, reviews, shipping options to a country, image search, store details and store products, category tree, hot products and SuperDeals.",
    whenToUse: "Use for AliExpress specifically. For Amazon use realtime_amazon_data; for cross-retailer comparison use realtime_product_search.",
  },
  realtime_costco_data: {
    summary: "Costco product search and product details.",
  },
  realtime_bestbuy_data: {
    summary:
      "Best Buy product data: search, product details by SKU (price, regular price and savings, specifications, variants, availability), product reviews, similar products, and trending products.",
    whenToUse:
      "Use for Best Buy specifically. For Target use realtime_target_data; for Walmart use real_time_walmart_data; for cross-retailer comparison use realtime_product_search.",
  },
  realtime_homedepot_data: {
    summary: "Home Depot product search, products by category, product details, item lookup by SKU or model number, and product reviews.",
    whenToUse: "Use for Home Depot specifically. For Lowe's use realtime_lowes_data.",
  },
  realtime_lowes_data: {
    summary:
      "Lowe's product data: search, products by category, product details, item lookup by item number, model number or UPC, product reviews, and a store locator by US ZIP code. Prices, stock and pickup are per Lowe's store.",
    whenToUse: "Use for Lowe's specifically. For Home Depot use realtime_homedepot_data.",
  },
  real_time_wayfair_data: {
    summary: "Wayfair product search, product details and reviews (furniture and home goods).",
  },
  realtime_books_data: {
    summary: "Book search with metadata across major book sources.",
  },
  play_store_apps: {
    summary: "Google Play Store data: app search, app details, reviews, categories, developer apps and more.",
  },

  // Real estate
  realtime_zillow_data: {
    summary:
      "Zillow real estate data: search listings by location/coordinates/polygon, property details, and market trends.",
    whenToUse: "Use for Zillow. For Redfin listings use real_time_redfin_data.",
  },
  real_time_redfin_data: {
    summary: "Redfin real estate data: search listings by location/coordinates/polygon, property details and market trends.",
  },

  // Finance & events
  realtime_finance_data: {
    summary:
      "Real-time finance data: stock quotes/overviews, market trends, time series, company financials (income, balance sheet, cash flow), currency exchange and crypto.",
  },
  realtime_events_data: {
    summary: "Search local and online events, with full event details (concerts, conferences, festivals and more).",
  },

  // Contact & enrichment
  website_contacts_scraper: {
    summary: "Extract emails, phone numbers and social links from a website/domain; also find a website URL by keyword.",
    whenToUse: "Use to scrape contacts from a specific domain. To search the web for emails by person/company use email_search.",
  },
  email_search: {
    summary: "Find email addresses for a query within a given email domain (up to 5,000 results).",
    whenToUse: "Use to discover emails by query + domain. To scrape contacts from a known website use website_contacts_scraper.",
  },
  realtime_similarweb_data: {
    summary:
      "Similarweb website traffic profile by domain: estimated monthly visits and change, global, country and category ranks, engagement (visit duration, pages per visit, bounce rate), site category and description, and company info. Figures are monthly; period_start and period_end give the month.",
    whenToUse: "Use for a website's traffic, rank and engagement estimates. To scrape a site's contacts use website_contacts_scraper.",
  },

  // Infra / utility
  web_unblocker: {
    summary:
      "Fetch the raw HTML/content of any URL through OWN's anti-bot proxy network, with optional JavaScript rendering. A general-purpose unblocker for sites without a dedicated tool.",
    whenToUse: "Use only when no dedicated API covers the target site. Prefer the structured tools (Amazon, Zillow, etc.) when one exists.",
  },

  // LLM relays
  chatgpt: {
    summary: "Relay a chat prompt to ChatGPT (OpenAI) and get the model's response.",
  },
  gemini: {
    summary: "Relay a chat prompt to Google Gemini and get the model's response.",
  },
  copilot: {
    summary: "Relay a prompt to Microsoft Copilot and get the response.",
  },
};
