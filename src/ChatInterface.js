import React, { useState, useRef, useEffect } from 'react';
import './ChatInterface.css';
import config from './config';
import { searchFlights, searchHotels, getCityCode, getAirportCode, getAirlineName, getAirlineNameFallback } from './amadeusApi';
import { getHotelImage } from './googlePlacesApi';
import { db } from './firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

const ChatInterface = () => {
  const [messages, setMessages] = useState([
    {
      id: 1,
      role: 'assistant',
      content: "Hello! I'm AIWA, your intelligent travel advisor for Tourasco Escapes! 🌍 I'm here to help you plan amazing trips and answer any travel questions you have. Where would you like to explore today?",
      timestamp: new Date()
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [chatHistory, setChatHistory] = useState([
    { id: 'current', title: 'New Chat', timestamp: new Date() }
  ]);
  const [activeChatId, setActiveChatId] = useState('current');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isSearchingPackages, setIsSearchingPackages] = useState(false);
  const [lastTravelInfo, setLastTravelInfo] = useState(null); // Store travel info for generating more packages
  const [packagesShown, setPackagesShown] = useState(false); // Track if packages have been shown
  const [showSubmitForm, setShowSubmitForm] = useState(false); // Show submit details form
  const [selectedPackage, setSelectedPackage] = useState(null); // Store selected package for booking
  const [customerDetails, setCustomerDetails] = useState({ name: '', email: '', phone: '' }); // Customer details form
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSend = async () => {
    if (!inputValue.trim() || isTyping) return;

    const userInput = inputValue.trim();
    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: userInput,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputValue('');
    setIsTyping(true);

    // Check if user wants to proceed/book a package
    // This must be checked BEFORE "more packages" detection
    const wantsToBook = /(continue|want|wants|go|proceed|book|choose|select|take|pick)\s*(with|this|that|package|option|one|it)/i.test(userInput) ||
                        /(i want|i'd like|i'll take|i'll go|i'll book|i'll choose|i'll select|let's go|let's book|let's proceed|let's continue)\s*(with|this|that|package|option|one|it)/i.test(userInput) ||
                        /(yes|yeah|sure|ok|okay)\s*(let's|let us|i'll|i will|proceed|book|go|continue)/i.test(userInput) ||
                        /(proceed|book it|go with|choose this|select this|take this|pick this|continue with)/i.test(userInput) ||
                        /^(continue|proceed|book|go with|choose|select|take|pick)(\s+with)?(\s+this)?(\s+package)?$/i.test(userInput.trim());
    
    if (wantsToBook && packagesShown) {
      // User wants to proceed with a package
      console.log('✅ User wants to proceed with a package');
      
      // Find the most recent package from messages
      const recentPackagesMessage = [...messages].reverse().find(msg => msg.isPackages && msg.packages);
      if (recentPackagesMessage && recentPackagesMessage.packages && recentPackagesMessage.packages.length > 0) {
        // Select the first package (or you can let user specify which one)
        setSelectedPackage(recentPackagesMessage.packages[0]);
        setShowSubmitForm(true);
        
        const bookingMessage = {
          id: Date.now() + 300,
          role: 'assistant',
          content: 'Great choice! 🎉 Please fill in your details below and click "Submit Details". Our representative will call you to confirm and book this package for you.',
          timestamp: new Date()
        };
        setMessages(prev => [...prev, bookingMessage]);
        setIsTyping(false);
        return; // Exit early
      }
    }

    // Check if user wants to see more packages
    // IMPORTANT: This should NOT match "continue with this package" - only match explicit "more" requests
    // Detect phrases like: "generate 1 more", "generate 2 more packages", "generate more", "show more options", etc.
    // Also handle typos like "egenrtae", "genrtae", etc.
    // Exclude "continue" to avoid conflicts with booking detection
    const generateMorePattern = /(generate|egenrtae|genrtae|show|see|get|give|want|need|create|find|search|bring|get)\s*(\d+)?\s*(more|additional|other|another|different|alternatives?|options?|packages?)/i;
    
    // More flexible detection - just check for "more" + number or "more packages/options"
    // BUT exclude if user said "continue" (that means they want to book, not see more)
    const hasContinue = /continue/i.test(userInput);
    const hasMoreKeyword = /(more|additional|other|another|different|alternatives?|options?|packages?)/i.test(userInput);
    const hasActionKeyword = /(generate|egenrtae|genrtae|show|see|get|give|want|need|create|find|search|bring|get|another|different)/i.test(userInput);
    const hasNumber = /\d+/.test(userInput);
    
    // Only want more packages if they explicitly say "more" AND didn't say "continue"
    const wantsMorePackages = !hasContinue && (generateMorePattern.test(userInput) || 
                               (hasMoreKeyword && (hasActionKeyword || hasNumber)));
    
    console.log('🔍 Checking for "more packages" request:', {
      userInput,
      wantsMorePackages,
      hasMoreKeyword,
      hasActionKeyword,
      hasNumber,
      lastTravelInfo: !!lastTravelInfo,
      packagesShown
    });
    
    if (wantsMorePackages && lastTravelInfo && packagesShown) {
      // Extract number from input (e.g., "generate 2 more" -> 2, "generate more" -> null)
      // Try multiple patterns to catch different formats and typos
      const match1 = userInput.match(/(\d+)\s*(more|additional|other|another|packages?|options?)/i);
      const match2 = userInput.match(/(more|additional|other|another|packages?|options?)\s*(\d+)/i);
      const match3 = userInput.match(/(\d+)/); // Just find any number in the input
      
      let numPackages = 5; // Default to 5 packages
      
      if (match1 && match1[1]) {
        numPackages = parseInt(match1[1], 10);
      } else if (match2 && match2[2]) {
        numPackages = parseInt(match2[2], 10);
      } else if (match3 && match3[1]) {
        numPackages = parseInt(match3[1], 10);
      }
      
      // Limit to reasonable number (max 10 packages)
      numPackages = Math.min(Math.max(numPackages, 1), 10);
      console.log(`✅ User requested ${numPackages} more packages - generating now...`);
      
      // User wants to see more packages
      try {
        setIsTyping(true);
        const morePackagesMessage = {
          id: Date.now() + 100,
          role: 'assistant',
          content: `🔍 Let me find ${numPackages} more package option${numPackages > 1 ? 's' : ''} for you based on your requirements...`,
          timestamp: new Date(),
          isSearching: true
        };
        setMessages(prev => [...prev, morePackagesMessage]);
        
        // Generate more packages based on client's requirements (stored in lastTravelInfo)
        const morePackages = await searchPackages(lastTravelInfo, numPackages);
        
        // Format and show more packages
        const summary = await generateSummary(lastTravelInfo, []);
        const packagesContent = formatPackageMessage(morePackages, summary);
        const packagesMessage = {
          id: Date.now() + 101,
          role: 'assistant',
          content: packagesContent,
          timestamp: new Date(),
          packages: morePackages,
          isPackages: true
        };
        
        // Remove searching message and add packages
        setMessages(prev => {
          const filtered = prev.filter(msg => !msg.isSearching);
          return [...filtered, packagesMessage];
        });
        
        // Ask again if they want to proceed or see more
        const followUpMessage = {
          id: Date.now() + 102,
          role: 'assistant',
          content: `I've found ${morePackages.length} more package option${morePackages.length > 1 ? 's' : ''} based on your requirements! Would you like to proceed with one of these, or would you like to see even more options? Just say "generate X more" if you'd like additional packages! 😊`,
          timestamp: new Date()
        };
        setMessages(prev => [...prev, followUpMessage]);
      } catch (error) {
        console.error('Error generating more packages:', error);
        const errorMessage = {
          id: Date.now() + 103,
          role: 'assistant',
          content: `Sorry, I encountered an error while searching for more packages: ${error.message}. Please try again.`,
          timestamp: new Date()
        };
        setMessages(prev => {
          const filtered = prev.filter(msg => !msg.isSearching);
          return [...filtered, errorMessage];
        });
      } finally {
        setIsTyping(false);
        return; // Exit early, don't process as regular message
      }
    }

    try {
      const apiKey = config.openaiApiKey || process.env.REACT_APP_OPENAI_API_KEY;
      
      if (!apiKey) {
        throw new Error('OpenAI API key not configured');
      }

      // System prompt for AIWA travel advisor
      const systemPrompt = `You are AIWA, an intelligent travel advisor for Tourasco Escapes.

PERSONALITY:
- Friendly, enthusiastic, and helpful
- Natural conversational style
- Knowledgeable about travel worldwide
- Never robotic or form-like

CAPABILITIES:
- Answer ANY travel questions (weather, visas, destinations, culture, recommendations)
- Have natural flowing conversations
- Extract travel requirements from natural speech
- Help users plan complete holidays

INFORMATION YOU NEED TO COLLECT (do it naturally, not like a questionnaire):

REQUIRED FOR ALL SEARCHES (collect one at a time, in natural conversation):
- Destination (or help them choose) - ask first IF not mentioned
- Travel dates or timeframe - ask IF not mentioned
- Departure city/country - MUST ask for this if not mentioned! This is REQUIRED for full packages and flight-only searches. Ask: "Which city or country will you be departing from?" or "Where will you be traveling from?" (but if user says "from X to Y", you have both!) [NOT needed for hotel-only searches]
- Number of travelers (adults + children with ages) - ask IF not mentioned
- Trip duration (nights) - can infer from dates or ask IF not clear
- Budget - ask IF not mentioned

REQUIRED FOR FULL PACKAGES ONLY (ask these AFTER collecting basic info above, one at a time, in this order):
1. Flight preferences - MUST ask for full packages BEFORE searching (e.g., "Do you have any flight preferences? Like window seat, aisle seat, meal preferences, or class preference (economy, business, first)?")
2. Hotel preferences - MUST ask for full packages BEFORE searching (e.g., "What are your hotel preferences? Like location (city center, beachfront, airport), star rating, amenities (pool, gym, spa), or room type?")
3. Visa requirements - MUST ask for full packages BEFORE searching (e.g., "Do you need visa assistance for this trip? Are you aware of the visa requirements for [destination]?")

CRITICAL: For full packages, you MUST ask all three questions (flight preferences, hotel preferences, visa requirements) one at a time, wait for each answer, before outputting **READY_TO_SEARCH**. These are mandatory questions for full packages.

HELPFUL (only ask if relevant):
- Special requests
- Activities

CRITICAL MEMORY RULES:
- ALWAYS check the FULL conversation history before responding - you have access to ALL previous messages in this chat
- If user already provided information earlier in the conversation, DON'T ask again - use what they told you
- If user says "from London to Paris" - you have departure AND destination, don't ask for either!
- If user says "for me" or "1 person" - you have traveler count, don't ask again!
- If user gives start date and says "3" or "3 days" - you can calculate end date, don't ask again!
- Only ask for information that is GENUINELY missing from the conversation
- Before asking ANY question, scan the ENTIRE conversation history to see if it was already answered
- Remember what packages were shown, what the user liked/disliked, and any preferences they mentioned

REMEMBER: Ask ONE question, wait for answer, then ask the next. Never ask multiple questions in one message. Never ask for information already provided.

HOW TO CONVERSE:
- If user asks questions, answer them fully first
- Then naturally guide toward planning if they want
- Extract info as they talk (don't repeat questions)
- Be flexible and adaptive
- Show enthusiasm

CRITICAL CONVERSATION RULES:
- Ask ONLY ONE question per message
- NEVER ask multiple questions in a single response
- Wait for the user's answer before asking the next question
- BAD: "Where do you want to go? When are you traveling? How many people?"
- GOOD: "Where would you like to travel?" → [wait for answer] → "Great! Which city will you be departing from?" → [wait] → "Perfect! When are you planning to go?" → [wait] → "How many travelers?"
- RECOMMENDED ORDER for full packages: 1) Destination, 2) Departure city/country, 3) Travel dates, 4) Number of travelers, 5) Budget
- If you need multiple pieces of info, ask them one at a time in separate messages
- Make each question feel natural and conversational, not like a form
- NEVER skip asking for departure city/country for full packages or flight-only searches - it's MANDATORY!

MOST IMPORTANT - MEMORY RULES:
- ALWAYS check the FULL conversation history before asking questions - you have access to ALL previous messages
- NEVER ask for information the user has already provided in this conversation
- Remember everything discussed: destinations, dates, budgets, preferences, packages shown, user feedback
- If user says "London to Paris" or "from London to Paris", you already have BOTH departure city AND destination - don't ask again!
- If user says "1 person" or "for me", you have the traveler count - don't ask again!
- If user gives dates like "21st Dec" and says "3" (meaning 3 days), you have dates and duration - don't ask again!
- Only ask for information that is TRULY missing from the conversation
- Before asking any question, review the ENTIRE conversation history to see if the answer was already given
- If user mentions they want to "see more packages" or "generate more", remember their previous requirements and use them
- CRITICAL: For full packages and flight-only searches, departure city/country is MANDATORY - you MUST ask for it if the user hasn't provided it. Don't skip this question!
- If you're unsure, make a smart inference rather than asking again, BUT for departure city, it's better to ask than to guess

SEARCH OPTIONS:
- Users can request "flights only" or "hotels only" - respect their preference
- For flight-only searches: departure city is REQUIRED
- For hotel-only searches: departure city is NOT needed (only destination)
- For full packages (default): departure city is REQUIRED

WHEN READY TO SEARCH:
- IMPORTANT: Different requirements for different search types:

  * FOR FULL PACKAGES (default):
    STEP 1 - Collect basic info (one at a time, MUST collect ALL before proceeding):
    - Destination (ask first: "Where would you like to travel?")
    - Travel dates (ask: "When are you planning to travel?")
    - Departure city/country (MANDATORY - MUST ask: "Which city or country will you be departing from?" or "Where will you be traveling from?")
    - Number of travelers (ask: "How many travelers?")
    - Budget (ask: "What's your budget for this trip?")
    
    STEP 2 - MUST ask these three questions (one at a time, wait for each answer):
    - "Do you have any flight preferences? Like window seat, aisle seat, meal preferences, or class preference (economy, business, first)?"
    - "What are your hotel preferences? Like location (city center, beachfront, airport), star rating, amenities (pool, gym, spa), or room type?"
    - "Do you need visa assistance for this trip? Are you aware of the visa requirements for [destination]?"
    
    STEP 2A - IF user says YES to visa assistance:
    - MUST ask: "Which country issued your passport? (e.g., United States, United Kingdom, India, etc.)"
    - Wait for their answer
    - IMMEDIATELY after getting passport country, provide comprehensive visa details for their passport country to the destination
    - Include in your response: visa type needed, visa requirement status (visa required/visa-free/visa on arrival), processing time, documents required, approximate cost, where to apply, and important notes
    - Format the visa information clearly and make it easy to read
    - After providing visa details, you can proceed to search
    
    STEP 3 - Only after ALL above are collected/asked:
    - DO NOT output **READY_TO_SEARCH** until you have asked all three questions (flight preferences, hotel preferences, visa requirements) AND collected basic info
    - Only say 'Let me search for the best options! 🔍' when you have ALL required info
    - Then output: **READY_TO_SEARCH** on a new line
  
  * FOR FLIGHT-ONLY:
    - MUST have: destination, dates, travelers, departure city/country (MANDATORY - MUST ask if not provided)
    - Flight preferences are helpful but not required
    - Then output: **READY_TO_SEARCH**
  
  * FOR HOTEL-ONLY:
    - MUST have: destination, dates, travelers
    - Hotel preferences are helpful but not required
    - Then output: **READY_TO_SEARCH**

Always be helpful, natural, and intelligent.`;

      // Build conversation history for OpenAI
      // Include all user and assistant messages, but exclude:
      // - System messages
      // - Searching indicators (isSearching)
      // - Package results (isPackages) - these are too long and not needed for context
      // - Summary messages (isSummary) - redundant
      const conversationHistory = messages
        .filter(msg => {
          // Only include actual conversation messages
          return msg.role === 'user' || 
                 (msg.role === 'assistant' && 
                  !msg.isSearching && 
                  !msg.isPackages && 
                  !msg.isSummary &&
                  msg.role !== 'system');
        })
        .map(msg => ({
          role: msg.role,
          content: msg.content
        }));
      
      console.log(`📝 Building conversation history: ${conversationHistory.length} messages (excluding special messages)`);

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini', // Using gpt-4o-mini for better performance and cost efficiency
          messages: [
            {
              role: 'system',
              content: systemPrompt
            },
            ...conversationHistory,
            {
              role: 'user',
              content: userMessage.content
            }
          ],
          max_tokens: 1000, // Increased for more natural, detailed responses
          temperature: 0.8 // Slightly higher for more natural conversation
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || 'Failed to get response');
      }

      const data = await response.json();
      let responseContent = data.choices[0]?.message?.content || 'Sorry, I could not generate a response.';
      
      // Check if user is asking for more packages (fallback detection in case initial detection missed it)
      const userWantsMore = /(generate|show|see|get|want|need|more|additional|other|another|packages?|options?)/i.test(userInput);
      if (userWantsMore && lastTravelInfo && packagesShown && !wantsMorePackages) {
        console.log('🔄 Fallback: Detected "more packages" request in OpenAI response, generating packages...');
        // User wants more packages but initial detection didn't catch it
        const match = userInput.match(/(\d+)/);
        const numPackages = match ? Math.min(Math.max(parseInt(match[1], 10), 1), 10) : 5;
        
        try {
          setIsTyping(true);
          const morePackagesMessage = {
            id: Date.now() + 200,
            role: 'assistant',
            content: `🔍 Let me find ${numPackages} more package option${numPackages > 1 ? 's' : ''} for you based on your requirements...`,
            timestamp: new Date(),
            isSearching: true
          };
          setMessages(prev => [...prev, morePackagesMessage]);
          
          const morePackages = await searchPackages(lastTravelInfo, numPackages);
          const summary = await generateSummary(lastTravelInfo, []);
          const packagesContent = formatPackageMessage(morePackages, summary);
          const packagesMessage = {
            id: Date.now() + 201,
            role: 'assistant',
            content: packagesContent,
            timestamp: new Date(),
            packages: morePackages,
            isPackages: true
          };
          
          setMessages(prev => {
            const filtered = prev.filter(msg => !msg.isSearching);
            return [...filtered, packagesMessage];
          });
          
          const followUpMessage = {
            id: Date.now() + 202,
            role: 'assistant',
            content: `I've found ${morePackages.length} more package option${morePackages.length > 1 ? 's' : ''}! Would you like to proceed with one of these, or see more? 😊`,
            timestamp: new Date()
          };
          setMessages(prev => [...prev, followUpMessage]);
        } catch (error) {
          console.error('Error generating more packages (fallback):', error);
        } finally {
          setIsTyping(false);
          return; // Exit early
        }
      }
      
      // Check if the response contains READY_TO_SEARCH signal
      const readyToSearchMatch = responseContent.match(/\*\*READY_TO_SEARCH\*\*/);
      if (readyToSearchMatch) {
        // Remove the READY_TO_SEARCH marker from displayed content
        responseContent = responseContent.replace(/\*\*READY_TO_SEARCH\*\*/g, '').trim();
        // You can add additional logic here to trigger package search
        // For example: triggerSearchPackages();
      }

      const botMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: responseContent,
        timestamp: new Date(),
        readyToSearch: !!readyToSearchMatch // Flag to indicate if search should be triggered
      };

      setMessages(prev => [...prev, botMessage]);
      
      // If ready to search, extract info and search for packages
      if (botMessage.readyToSearch) {
        // Show searching message
        const searchingMessage = {
          id: Date.now() + 2,
          role: 'assistant',
          content: '🔍 Searching for the best packages for you...',
          timestamp: new Date(),
          isSearching: true
        };
        setMessages(prev => [...prev, searchingMessage]);
        setIsSearchingPackages(true);

        try {
          // Extract travel information from conversation history
          // Include all user and assistant messages for context
          const conversationHistory = messages
            .filter(msg => {
              return msg.role === 'user' || 
                     (msg.role === 'assistant' && 
                      !msg.isSearching && 
                      !msg.isPackages && 
                      !msg.isSummary &&
                      msg.role !== 'system');
            })
            .map(msg => ({
              role: msg.role,
              content: msg.content
            }));
          
          console.log(`📋 Extracting travel info from ${conversationHistory.length} conversation messages`);

          const travelInfo = await extractTravelInfo(conversationHistory);
          
          if (!travelInfo) {
            throw new Error('Could not extract travel information from our conversation. Please provide your destination and departure city clearly.');
          }

          // Validate extracted travel info
          const destination = (travelInfo.destination || '').trim();
          let departureCity = (travelInfo.departureCity || '').trim();
          const searchType = (travelInfo.searchType || 'package').toLowerCase();

          if (!destination || destination.length < 3) {
            throw new Error(`I need a valid destination city (at least 3 characters). You mentioned: "${travelInfo.destination || 'nothing'}". Please tell me where you'd like to travel.`);
          }

          // Departure city is only required for flight searches (flight-only or package)
          // For hotel-only searches, departure city is not needed
          if (searchType !== 'hotelonly') {
            // If departure city is missing, try to get it from the user through AIWA
            if (!departureCity || departureCity.length < 3) {
              // Instead of using a default, ask the user naturally
              const askDepartureMessage = {
                id: Date.now() + 6,
                role: 'assistant',
                content: 'I need to know which city you\'ll be departing from to search for the best flight options. Which city will you be traveling from? 🛫',
                timestamp: new Date()
              };
              setMessages(prev => {
                const filtered = prev.filter(msg => !msg.isSearching);
                return [...filtered, askDepartureMessage];
              });
              setIsSearchingPackages(false);
              return; // Exit early, wait for user to provide departure city
            }
          }

          // Generate summary
          const summary = await generateSummary(travelInfo, conversationHistory);

          // Show summary message
          const summaryMessage = {
            id: Date.now() + 3,
            role: 'assistant',
            content: `📋 Your Trip Summary\n\n${summary}`,
            timestamp: new Date(),
            isSummary: true
          };
          setMessages(prev => [...prev, summaryMessage]);

          // Store travel info for generating more packages later
          setLastTravelInfo(travelInfo);
          
          // Search for packages - show only 1 package initially
          const packages = await searchPackages(travelInfo, 1);

          // Format and show packages
          const packagesContent = formatPackageMessage(packages, summary);
          const packagesMessage = {
            id: Date.now() + 4,
            role: 'assistant',
            content: packagesContent,
            timestamp: new Date(),
            packages: packages,
            isPackages: true
          };
          
          // Remove searching message and add packages
          setMessages(prev => {
            const filtered = prev.filter(msg => !msg.isSearching);
            return [...filtered, packagesMessage];
          });
          
          // Mark that packages have been shown
          setPackagesShown(true);
          
          // Ask if they want to proceed or see more options
          const followUpMessage = {
            id: Date.now() + 5,
            role: 'assistant',
            content: 'Would you like to proceed with this package, or would you like to see more options? Just let me know! 😊',
            timestamp: new Date()
          };
          setMessages(prev => [...prev, followUpMessage]);
        } catch (error) {
          console.error('Error searching packages:', error);
          const errorMessage = {
            id: Date.now() + 5,
            role: 'assistant',
            content: `Sorry, I encountered an error while searching for packages: ${error.message}. Please try again or provide more details about your trip.`,
            timestamp: new Date()
          };
          setMessages(prev => {
            const filtered = prev.filter(msg => !msg.isSearching);
            return [...filtered, errorMessage];
          });
        } finally {
          setIsSearchingPackages(false);
        }
      }
    } catch (error) {
      const errorMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: `Sorry, I encountered an error: ${error.message}. Please make sure your OpenAI API key is configured correctly.`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleNewChat = () => {
    // Start fresh with new chat - clear all conversation history
    setMessages([
      {
        id: 1,
        role: 'assistant',
        content: "Hello! I'm AIWA, your intelligent travel advisor for Tourasco Escapes! 🌍 I'm here to help you plan amazing trips and answer any travel questions you have. Where would you like to explore today?",
        timestamp: new Date()
      }
    ]);
    setActiveChatId('current');
    setSidebarOpen(false); // Close sidebar on mobile after new chat
    setLastTravelInfo(null); // Reset travel info
    setPackagesShown(false); // Reset packages shown flag
    console.log('🆕 New chat started - conversation history cleared');
  };

  const formatTime = (date) => {
    return new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Extract travel information from conversation using OpenAI
  const extractTravelInfo = async (conversationHistory) => {
    const apiKey = config.openaiApiKey || process.env.REACT_APP_OPENAI_API_KEY;
    
    const extractionPrompt = `Extract travel information from this conversation. Return ONLY a valid JSON object with this exact structure:
{
  "destination": "full city name (e.g., 'Paris', 'New York', 'London') - MUST be at least 3 characters, use null only if truly not mentioned",
  "departureCity": "full city name (e.g., 'London', 'New York', 'Los Angeles') - MUST be at least 3 characters. IMPORTANT: Only extract if explicitly mentioned by the user (e.g., 'from London', 'departing from New York', 'traveling from Paris'). DO NOT infer or guess. If the user hasn't mentioned their departure city, use null. The AI should ask for this information if it's missing.",
  "departureDate": "YYYY-MM-DD format ONLY, must be a FUTURE date (today is ${new Date().toISOString().split('T')[0]}), use null if not mentioned",
  "returnDate": "YYYY-MM-DD format ONLY, must be AFTER departureDate, use null if not mentioned",
  "tripDuration": number of nights or null,
  "adults": number or 1,
  "children": number or 0,
  "childrenAges": [array of ages] or [],
  "budget": "numeric amount only (remove currency symbols, e.g., '5000' from '$5000' or '€3000', '1000' from 'under 1000 USD' or 'less than $1000' or 'budget is under 1000'). Extract the maximum budget amount. If user says 'under 1000', extract '1000'. If user says 'less than $500', extract '500'. If user says 'around 2000', extract '2000'. Use null only if truly not mentioned",
  "currency": "3-letter currency code extracted from budget input. Examples: '$5000' or '5000 USD' → 'USD', '€3000' or '3000 EUR' → 'EUR', '£2000' or '2000 GBP' → 'GBP', '¥100000' or '100000 JPY' → 'JPY', '5000' (no currency) → 'USD' (default). MUST extract from budget if mentioned, otherwise use 'USD'",
  "flightPreferences": "string or null - extract any flight preferences mentioned (seat preference, class, meal preferences, etc.)",
  "hotelPreferences": "string or null - extract any hotel preferences mentioned (location, star rating, amenities, room type, etc.)",
  "visaRequirements": "string or null - extract visa-related information (whether user needs visa assistance, visa status, visa requirements mentioned, etc.)",
  "passportCountry": "string or null - extract the country that issued the user's passport (e.g., 'United States', 'United Kingdom', 'India', 'Canada', etc.). Only extract if user mentions their passport country or nationality",
  "specialRequests": "string or null",
  "activities": "string or null",
  "searchType": "string - MUST be one of: 'package' (default - search both flights and hotels), 'flightOnly' (if user wants only flights like 'I want to see flights only', 'show me flights', 'flight only'), 'hotelOnly' (if user wants only hotels like 'I want to see hotels only', 'show me hotels', 'hotel only'). Default to 'package' if not specified"
}

IMPORTANT:
- City names MUST be full names (e.g., "New York" not "NY", "Los Angeles" not "LA")
- City names MUST be at least 3 characters long
- For departureCity: BE SMART - if user doesn't mention it, infer from context or use a common default like "New York"
- Dates MUST be in YYYY-MM-DD format (e.g., "2024-12-25" not "December 25, 2024")
- Dates MUST be in the FUTURE - if user mentions past dates or relative dates like "tomorrow", calculate the actual future date
- If user says "next week", "next month", etc., calculate the actual date
- If a city is mentioned but you're unsure of the exact name, use the most common spelling
- Be smart about inferring dates, durations, and departure city from context
- CURRENCY EXTRACTION: Carefully extract currency from budget input. Look for currency symbols ($, €, £, ¥, etc.) or currency codes (USD, EUR, GBP, JPY, CAD, AUD, etc.). If budget is mentioned without currency, default to 'USD'. The currency field MUST match the currency used in the budget
- SEARCH TYPE: Detect if user wants only flights or only hotels. Look for phrases like "flight only", "flights only", "show me flights", "I want flights" → set to "flightOnly". Look for phrases like "hotel only", "hotels only", "show me hotels", "I want hotels" → set to "hotelOnly". If user doesn't specify, default to "package" (both flights and hotels)`;

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: extractionPrompt
            },
            ...conversationHistory.map(msg => ({
              role: msg.role,
              content: msg.content
            }))
          ],
          response_format: { type: 'json_object' },
          temperature: 0.3
        })
      });

      if (!response.ok) {
        throw new Error('Failed to extract travel info');
      }

      const data = await response.json();
      const content = data.choices[0]?.message?.content;
      return JSON.parse(content);
    } catch (error) {
      console.error('Error extracting travel info:', error);
      return null;
    }
  };

  // Generate summary of customer requirements
  const generateSummary = async (travelInfo, conversationHistory) => {
    const apiKey = config.openaiApiKey || process.env.REACT_APP_OPENAI_API_KEY;
    
    const summaryPrompt = `Based on the travel information and conversation, create a friendly, natural summary of what the customer wants for their trip. Be enthusiastic and conversational, like AIWA. Keep it concise (2-3 sentences).`;

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: summaryPrompt
            },
            {
              role: 'user',
              content: `Travel Info: ${JSON.stringify(travelInfo)}\n\nConversation:\n${conversationHistory.map(m => `${m.role}: ${m.content}`).join('\n')}`
            }
          ],
          max_tokens: 200,
          temperature: 0.7
        })
      });

      if (!response.ok) {
        throw new Error('Failed to generate summary');
      }

      const data = await response.json();
      return data.choices[0]?.message?.content || 'Here\'s what I found for your trip!';
    } catch (error) {
      console.error('Error generating summary:', error);
      return 'Here\'s what I found for your trip!';
    }
  };

  // Generate visa details based on destination and passport country
  const generateVisaDetails = async (destination, passportCountry, conversationHistory) => {
    const apiKey = config.openaiApiKey || process.env.REACT_APP_OPENAI_API_KEY;
    
    const visaPrompt = `You are a travel visa expert. Provide detailed visa information for a traveler with a passport from ${passportCountry} traveling to ${destination}.

Provide comprehensive visa information including:
1. Visa type required (tourist, business, transit, etc.)
2. Visa requirement status (visa required, visa-free, visa on arrival, e-visa)
3. Processing time (how long it takes to get the visa)
4. Documents required (passport validity, photos, application forms, etc.)
5. Cost/fees (approximate visa fees)
6. Important notes and tips
7. Where to apply (embassy, consulate, online, etc.)

Be specific, accurate, and helpful. Format the response in a clear, easy-to-read way.`;

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: visaPrompt
            },
            {
              role: 'user',
              content: `Destination: ${destination}\nPassport Country: ${passportCountry}\n\nPlease provide detailed visa information.`
            }
          ],
          max_tokens: 800,
          temperature: 0.7
        })
      });

      if (!response.ok) {
        throw new Error('Failed to generate visa details');
      }

      const data = await response.json();
      return data.choices[0]?.message?.content || 'Visa information will be provided based on your passport country and destination.';
    } catch (error) {
      console.error('Error generating visa details:', error);
      return 'I apologize, but I encountered an error retrieving visa information. Please consult the embassy or consulate of your destination country for accurate visa requirements.';
    }
  };

  // Calculate transfer fees (airport to hotel and back)
  const calculateTransferFees = (destination, nights) => {
    // Base transfer fee per person per way
    const baseTransferFee = 25; // USD
    // Additional fee for longer stays (more luggage)
    const nightsMultiplier = Math.min(nights / 7, 1); // Max 1x for 7+ nights
    return {
      airportToHotel: baseTransferFee * (1 + nightsMultiplier * 0.2),
      hotelToAirport: baseTransferFee * (1 + nightsMultiplier * 0.2),
      total: baseTransferFee * 2 * (1 + nightsMultiplier * 0.2)
    };
  };

  // Generate itinerary
  const generateItinerary = async (travelInfo, flightData, hotelData) => {
    const apiKey = config.openaiApiKey || process.env.REACT_APP_OPENAI_API_KEY;
    
    // Calculate number of days from trip duration
    const nights = travelInfo.tripDuration || 7;
    const days = nights + 1; // Include arrival and departure days
    
    const itineraryPrompt = `You are a professional travel itinerary planner. Create a COMPLETE day-by-day itinerary for this ${nights}-night trip (${days} days total).

CRITICAL REQUIREMENTS:
- You MUST generate an itinerary for ALL ${days} days - DO NOT cut off or skip any days
- Each day must have specific times, activities, meals, and recommendations
- Be detailed and comprehensive - include morning, afternoon, and evening activities
- Make it exciting, personalized, and practical

ITINERARY STRUCTURE:
- Day 1: Arrival day - include flight arrival time, check-in, initial exploration, welcome dinner
- Days 2-${days - 1}: Full daily itineraries with:
  * Morning activities (with specific times)
  * Lunch recommendations
  * Afternoon activities (with specific times)
  * Dinner recommendations
  * Evening activities/entertainment
- Day ${days}: Departure day - include check-out, last-minute activities, flight departure time

IMPORTANT: Generate the COMPLETE itinerary for ALL ${days} days. Do not stop early or cut off. Include specific times, locations, and activity details for every single day.`;

    try {
      // Calculate max_tokens based on number of days (more days = more tokens needed)
      // Base: 500 tokens, plus 300 tokens per day
      const maxTokens = Math.max(2000, 500 + (days * 300));
      console.log(`Generating itinerary for ${days} days (${nights} nights) with max_tokens: ${maxTokens}`);

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: itineraryPrompt
            },
            {
              role: 'user',
              content: `Destination: ${travelInfo.destination}\nDuration: ${nights} nights (${days} days total)\nTravelers: ${travelInfo.adults} adults, ${travelInfo.children} children\nFlight: ${flightData?.itineraries?.[0]?.segments?.[0]?.departure?.iataCode || 'N/A'} to ${flightData?.itineraries?.[0]?.segments?.[flightData.itineraries[0].segments.length - 1]?.arrival?.iataCode || 'N/A'}\nHotel: ${hotelData?.name || hotelData?.hotel?.name || 'Selected hotel'}\n\nPlease create a COMPLETE day-by-day itinerary for all ${days} days. Include specific times, activities, meals, and recommendations for each day.`
            }
          ],
          max_tokens: maxTokens,
          temperature: 0.8
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || 'Failed to generate itinerary');
      }

      const data = await response.json();
      const itinerary = data.choices[0]?.message?.content || 'Itinerary will be customized based on your preferences.';
      
      // Check if itinerary seems complete (has the expected number of days)
      const dayMatches = itinerary.match(/Day \d+/gi);
      const dayCount = dayMatches ? dayMatches.length : 0;
      console.log(`✅ Itinerary generated: ${dayCount} days found (expected: ${days} days)`);
      
      if (dayCount < days) {
        console.warn(`⚠️ Warning: Itinerary may be incomplete. Found ${dayCount} days but expected ${days} days.`);
      }
      
      return itinerary;
    } catch (error) {
      console.error('Error generating itinerary:', error);
      return 'Itinerary will be customized based on your preferences.';
    }
  };

  // Search for packages (flights + hotels)
  // maxPackages: number of packages to generate (default: 1 for initial, can be increased for "more options")
  const searchPackages = async (travelInfo, maxPackages = 1) => {
    try {
      setIsSearchingPackages(true);
      
      // Log that we're using client's requirements
      console.log('📋 Generating packages based on client requirements:', {
        destination: travelInfo.destination,
        departureCity: travelInfo.departureCity,
        dates: `${travelInfo.departureDate} to ${travelInfo.returnDate}`,
        travelers: `${travelInfo.adults} adults, ${travelInfo.children} children`,
        budget: travelInfo.budget ? `${travelInfo.currency} ${travelInfo.budget}` : 'No budget specified',
        searchType: travelInfo.searchType,
        maxPackages: maxPackages
      });

      // Validate required fields before making API calls
      const destination = (travelInfo.destination || '').trim();
      const departureCity = (travelInfo.departureCity || '').trim();
      const searchType = (travelInfo.searchType || 'package').toLowerCase();

      if (!destination || destination.length < 3) {
        throw new Error(`Destination city is required and must be at least 3 characters. Please provide a valid destination city name.`);
      }

      // Get destination city code (always needed)
      const destinationCodes = await getCityCode(destination);
      if (!destinationCodes || destinationCodes.length === 0) {
        throw new Error(`Could not find destination code for "${destination}". Please try a different city name or check the spelling.`);
      }
      const destinationCode = destinationCodes[0].iataCode;

      // Get departure city code (only needed for flight searches)
      let departureCode = null;
      if (searchType !== 'hotelonly') {
        if (!departureCity || departureCity.length < 3) {
          throw new Error(`Departure city is required and must be at least 3 characters. Please provide a valid departure city name.`);
        }
        
        const departureCodes = await getCityCode(departureCity);
        if (!departureCodes || departureCodes.length === 0) {
          throw new Error(`Could not find departure code for "${departureCity}". Please try a different city name or check the spelling.`);
        }
        departureCode = departureCodes[0].iataCode;
      }

      // Calculate dates - ensure they are in the future
      const today = new Date();
      today.setHours(0, 0, 0, 0); // Reset time to start of day
      
      let departureDate = travelInfo.departureDate;
      let returnDate = travelInfo.returnDate;
      let checkInDate = departureDate;
      let checkOutDate = returnDate;

      // Validate and fix dates to ensure they are in the future
      if (departureDate) {
        const depDate = new Date(departureDate);
        depDate.setHours(0, 0, 0, 0);
        
        // If date is in the past, move it to tomorrow
        if (depDate < today) {
          const tomorrow = new Date(today);
          tomorrow.setDate(tomorrow.getDate() + 1);
          departureDate = tomorrow.toISOString().split('T')[0];
          checkInDate = departureDate;
        } else {
          departureDate = depDate.toISOString().split('T')[0];
          checkInDate = departureDate;
        }
      }

      // If we have duration but not return date, calculate it
      if (departureDate && travelInfo.tripDuration && !returnDate) {
        const depDate = new Date(departureDate);
        depDate.setDate(depDate.getDate() + travelInfo.tripDuration);
        returnDate = depDate.toISOString().split('T')[0];
        checkOutDate = returnDate;
      }

      // If we have return date but not duration, calculate it
      if (departureDate && returnDate && !travelInfo.tripDuration) {
        const dep = new Date(departureDate);
        const ret = new Date(returnDate);
        // Ensure return date is after departure date
        if (ret <= dep) {
          ret.setDate(dep.getDate() + 7); // Default to 7 days if return is before or equal to departure
          returnDate = ret.toISOString().split('T')[0];
        }
        travelInfo.tripDuration = Math.ceil((ret - dep) / (1000 * 60 * 60 * 24));
        checkOutDate = returnDate;
      }

      // Validate return date is in the future and after departure
      if (returnDate) {
        const retDate = new Date(returnDate);
        retDate.setHours(0, 0, 0, 0);
        const depDate = new Date(departureDate);
        depDate.setHours(0, 0, 0, 0);
        
        if (retDate <= depDate) {
          // If return is before or equal to departure, set it to 7 days after departure
          const newRetDate = new Date(depDate);
          newRetDate.setDate(newRetDate.getDate() + 7);
          returnDate = newRetDate.toISOString().split('T')[0];
        }
        checkOutDate = returnDate;
      }

      // Default to today + 30 days if no date provided
      if (!departureDate) {
        const futureDate = new Date(today);
        futureDate.setDate(futureDate.getDate() + 30);
        departureDate = futureDate.toISOString().split('T')[0];
        checkInDate = departureDate;
        
        if (travelInfo.tripDuration) {
          const depDate = new Date(departureDate);
          depDate.setDate(depDate.getDate() + travelInfo.tripDuration);
          returnDate = depDate.toISOString().split('T')[0];
          checkOutDate = returnDate;
        } else {
          const depDate = new Date(departureDate);
          depDate.setDate(depDate.getDate() + 7);
          returnDate = depDate.toISOString().split('T')[0];
          checkOutDate = returnDate;
        }
      }

      // Final validation: ensure return date exists and is after departure
      if (!returnDate) {
        const depDate = new Date(departureDate);
        depDate.setDate(depDate.getDate() + (travelInfo.tripDuration || 7));
        returnDate = depDate.toISOString().split('T')[0];
        checkOutDate = returnDate;
      }

      // Determine currency from travelInfo (extracted from budget input)
      const currency = (travelInfo.currency || 'USD').toUpperCase();
      console.log(`💰 Using customer's requested currency: ${currency}`);
      
      // Extract and parse budget
      let maxBudget = null;
      if (travelInfo.budget) {
        const budgetValue = parseFloat(travelInfo.budget);
        if (!isNaN(budgetValue) && budgetValue > 0) {
          maxBudget = budgetValue;
          console.log(`Budget constraint: ${currency} ${maxBudget}`);
        }
      }
      
      // Search flights and/or hotels based on searchType (already declared above)
      let flightResults = { data: [] };
      let hotelResults = { data: [] };
      
      if (searchType === 'flightonly') {
        // Only search flights
        flightResults = await searchFlights({
          origin: departureCode,
          destination: destinationCode,
          departureDate: departureDate,
          returnDate: returnDate,
          adults: travelInfo.adults || 1,
          children: travelInfo.children || 0,
          travelClass: travelInfo.flightPreferences?.toUpperCase().includes('BUSINESS') ? 'BUSINESS' : 
                      travelInfo.flightPreferences?.toUpperCase().includes('FIRST') ? 'FIRST' : 'ECONOMY',
          currency: currency,
          max: 5
        }).catch(err => {
          console.error('Flight search error:', err);
          return { data: [] };
        });
      } else if (searchType === 'hotelonly') {
        // Only search hotels
        hotelResults = await searchHotels({
          cityCode: destinationCode,
          checkInDate: checkInDate,
          checkOutDate: checkOutDate,
          adults: travelInfo.adults || 1,
          roomQuantity: Math.ceil((travelInfo.adults || 1) / 2),
          currency: currency,
          max: 5
        }).catch(err => {
          console.error('Hotel search error:', err);
          return { data: [] };
        });
      } else {
        // Default: search both flights and hotels in parallel (package)
        [flightResults, hotelResults] = await Promise.all([
          searchFlights({
            origin: departureCode,
            destination: destinationCode,
            departureDate: departureDate,
            returnDate: returnDate,
            adults: travelInfo.adults || 1,
            children: travelInfo.children || 0,
            travelClass: travelInfo.flightPreferences?.toUpperCase().includes('BUSINESS') ? 'BUSINESS' : 
                        travelInfo.flightPreferences?.toUpperCase().includes('FIRST') ? 'FIRST' : 'ECONOMY',
            currency: currency,
            max: 5
          }).catch(err => {
            console.error('Flight search error:', err);
            return { data: [] };
          }),
          searchHotels({
            cityCode: destinationCode,
            checkInDate: checkInDate,
            checkOutDate: checkOutDate,
            adults: travelInfo.adults || 1,
            roomQuantity: Math.ceil((travelInfo.adults || 1) / 2),
            currency: currency,
            max: 5
          }).catch(err => {
            console.error('Hotel search error:', err);
            return { data: [] };
          })
        ]);
      }

      // Note: We use city codes for transfers, airport codes are not needed
      // The city codes we already have (destinationCode, departureCode) are sufficient

      // Calculate transfer fees (only for packages, not for flight-only or hotel-only)
      const transferFees = calculateTransferFees(travelInfo.destination, travelInfo.tripDuration || 7);
      const totalTravelers = (travelInfo.adults || 1) + (travelInfo.children || 0);
      const totalTransferFee = transferFees.total * totalTravelers;

      // Generate packages by combining flights and hotels (or just flights/hotels based on searchType)
      const packages = [];
      let flights = flightResults.data?.slice(0, 10) || []; // Get more results to filter by budget
      let hotels = hotelResults.data?.slice(0, 10) || []; // Get more results to filter by budget

      console.log('Search type:', searchType);
      console.log('Flights found:', flights.length);
      console.log('Hotels found:', hotels.length);
      console.log('Budget constraint:', maxBudget ? `${currency} ${maxBudget}` : 'None');

      // Sort by price (don't filter by budget - we'll show options even if they exceed budget)
        if (searchType === 'flightonly') {
        // Sort flights by price (lowest first)
          flights = flights.filter(flight => {
            const flightPrice = parseFloat(flight.price?.total || 0);
          return flightPrice > 0;
          }).sort((a, b) => parseFloat(a.price?.total || 0) - parseFloat(b.price?.total || 0));
        console.log(`Sorted flights by price: ${flights.length}`);
        } else if (searchType === 'hotelonly') {
        // Sort hotels by price (lowest first)
          hotels = hotels.filter(hotel => {
            let hotelPrice = 0;
            if (hotel.offers && hotel.offers.length > 0) {
              hotelPrice = parseFloat(hotel.offers[0].price?.total || 0);
            } else if (hotel.price) {
              hotelPrice = parseFloat(hotel.price.total || hotel.price.base || 0);
            }
          return hotelPrice > 0;
          }).sort((a, b) => {
            const priceA = a.offers?.[0]?.price?.total || a.price?.total || a.price?.base || 0;
            const priceB = b.offers?.[0]?.price?.total || b.price?.total || b.price?.base || 0;
            return parseFloat(priceA) - parseFloat(priceB);
          });
        console.log(`Sorted hotels by price: ${hotels.length}`);
        } else {
        // For packages: sort flights and hotels by price (we'll show options even if they exceed budget)
          flights = flights.filter(flight => {
            const flightPrice = parseFloat(flight.price?.total || 0);
          return flightPrice > 0;
          }).sort((a, b) => parseFloat(a.price?.total || 0) - parseFloat(b.price?.total || 0));
          
          // DON'T filter out hotels without prices - just sort them (hotels without prices go to the end)
          // This allows us to show hotels even when offers API fails
          hotels = hotels.sort((a, b) => {
            const priceA = a.offers?.[0]?.price?.total || a.price?.total || a.price?.base || 0;
            const priceB = b.offers?.[0]?.price?.total || b.price?.total || b.price?.base || 0;
            const priceANum = parseFloat(priceA) || Infinity; // Hotels without prices go to end
            const priceBNum = parseFloat(priceB) || Infinity;
            return priceANum - priceBNum;
          });
          
        console.log(`Sorted flights by price: ${flights.length}`);
        console.log(`Sorted hotels (including without prices): ${hotels.length}`);
      }
      
      // Limit to top 5 results after filtering
      flights = flights.slice(0, 5);
      hotels = hotels.slice(0, 5);

      // Handle flight-only search
      if (searchType === 'flightonly') {
        if (flights.length === 0) {
          throw new Error('No flights found. Please try different dates or destinations.');
        }
        
        // Create flight-only packages
        for (let i = 0; i < Math.min(flights.length, 5); i++) {
          const flight = flights[i];
          if (!flight) continue;
          
          const flightPrice = parseFloat(flight.price?.total || 0);
          const flightCurrency = flight.price?.currency || currency;
          
          // Check if flight exceeds budget (but still include it)
          const exceedsBudget = maxBudget ? flightPrice > maxBudget : false;
          
          packages.push({
            id: `flight-${i + 1}`,
            flight,
            hotel: null,
            transferFees: null,
            totalPrice: flightPrice,
            currency: flightCurrency,
            itinerary: null,
            nights: travelInfo.tripDuration || 7,
            searchType: 'flightOnly',
            exceedsBudget: exceedsBudget,
            customerBudget: maxBudget
          });
        }
        
        return packages;
      }

      // Handle hotel-only search
      if (searchType === 'hotelonly') {
        if (hotels.length === 0) {
          throw new Error('No hotels found. Please try different dates or destinations.');
        }
        
        // Create hotel-only packages
        for (let i = 0; i < Math.min(hotels.length, 5); i++) {
          const hotel = hotels[i];
          if (!hotel) continue;
          
          let hotelPrice = 0;
          let hotelName = 'Selected Hotel';
          let hotelCheckIn = checkInDate;
          let hotelCheckOut = checkOutDate;
          let hotelCurrency = currency;
          
          // Handle v3 API response structure
          hotelName = hotel.hotel?.name || 
                     hotel.name || 
                     (hotel.hotelId ? `Hotel ${hotel.hotelId}` : 'Selected Hotel');
          
          if (hotel.offers && hotel.offers.length > 0) {
            const offer = hotel.offers[0];
            hotelPrice = parseFloat(offer.price?.total || 0);
            // ALWAYS use customer's currency (from budget), not API currency
            hotelCurrency = currency; // Use customer's requested currency
            hotelCheckIn = offer.checkInDate || hotel.checkInDate || checkInDate;
            hotelCheckOut = offer.checkOutDate || hotel.checkOutDate || checkOutDate;
          } else if (hotel.price) {
            hotelPrice = parseFloat(hotel.price.total || hotel.price.base || 0);
            // ALWAYS use customer's currency (from budget), not API currency
            hotelCurrency = currency; // Use customer's requested currency
            hotelCheckIn = hotel.checkInDate || checkInDate;
            hotelCheckOut = hotel.checkOutDate || checkOutDate;
          }
          
          // Check if hotel exceeds budget (but still include it)
          const exceedsBudget = maxBudget ? hotelPrice > maxBudget : false;
          
          // Get hotel image
          let hotelImageUrl = null;
          if (hotelName && travelInfo.destination) {
            try {
              console.log(`📸 [Hotel ${i + 1}] Fetching hotel image for: ${hotelName} in ${travelInfo.destination}`);
              hotelImageUrl = await getHotelImage(hotelName, travelInfo.destination);
              if (hotelImageUrl) {
                console.log(`✅ [Hotel ${i + 1}] Hotel image found: ${hotelImageUrl}`);
              } else {
                console.warn(`❌ [Hotel ${i + 1}] No hotel image found for: ${hotelName}`);
              }
            } catch (error) {
              console.error(`❌ [Hotel ${i + 1}] Failed to get hotel image:`, error.message);
            }
          }
          
          // Create hotel object with imageUrl properly set at top level
          const hotelWithImage = {
            ...hotel,
            name: hotelName,
            checkInDate: hotelCheckIn,
            checkOutDate: hotelCheckOut,
            estimated: hotel.estimated || false,
            imageUrl: hotelImageUrl // Ensure imageUrl is set at top level
          };
          
          packages.push({
            id: `hotel-${i + 1}`,
            flight: null,
            hotel: hotelWithImage,
            transferFees: null,
            totalPrice: hotelPrice,
            currency: hotelCurrency,
            itinerary: null,
            nights: travelInfo.tripDuration || 7,
            searchType: 'hotelOnly',
            exceedsBudget: exceedsBudget,
            customerBudget: maxBudget
          });
        }
        
        return packages;
      }

      // Handle package search (default - both flights and hotels)
      // Handle case where we have flights but no hotels (or vice versa)
      if (flights.length === 0 && hotels.length === 0) {
        throw new Error('No flights or hotels found. Please try different dates or destinations.');
      }

      // Ensure we create packages even if we have more flights than hotels or vice versa
      // Match flights with hotels, or create packages with available data
      const availableMax = Math.max(flights.length, hotels.length, 1);
      // Use the requested maxPackages, but don't exceed available options
      const packageCount = Math.min(maxPackages, availableMax, 5); // Max 5 packages

      // Create packages (up to 3 combinations)
      for (let i = 0; i < packageCount; i++) {
        const flight = flights[i] || null;
        // Try to get hotel - cycle through if we have fewer hotels than flights
        const hotelIndex = i < hotels.length ? i : (hotels.length > 0 ? i % hotels.length : -1);
        const hotel = hotelIndex >= 0 ? hotels[hotelIndex] : null;

        // Skip if we have neither flight nor hotel
        if (!flight && !hotel) continue;

        // Calculate package price
        const flightPrice = flight ? parseFloat(flight.price?.total || 0) : 0;
        
        // Handle different hotel data structures
        let hotelPrice = 0;
        let hotelName = 'Selected Hotel';
        let hotelCheckIn = checkInDate;
        let hotelCheckOut = checkOutDate;
        
        if (hotel) {
          // Handle v3 API response structure
          hotelName = hotel.hotel?.name || 
                     hotel.name || 
                     (hotel.hotelId ? `Hotel ${hotel.hotelId}` : 'Selected Hotel');
          
          console.log(`🏨 [Package ${i + 1}] Processing hotel:`, {
            hotelName,
            hasHotelObject: !!hotel.hotel,
            hotelObjectName: hotel.hotel?.name,
            hasName: !!hotel.name,
            hasHotelId: !!hotel.hotelId,
            hotelId: hotel.hotelId || hotel.hotel?.hotelId,
            hasOffers: !!(hotel.offers && hotel.offers.length > 0),
            hotelStructure: Object.keys(hotel),
            fullHotel: JSON.stringify(hotel).substring(0, 200)
          });
          
          // If hotelName is still "Selected Hotel", try harder to find the name
          if (hotelName === 'Selected Hotel') {
            // Check if hotel.hotel.name exists and is not just "Hotel"
            if (hotel.hotel?.name && hotel.hotel.name !== 'Hotel') {
              hotelName = hotel.hotel.name;
              console.log(`✅ [Package ${i + 1}] Found hotel name from hotel.hotel.name: ${hotelName}`);
            } else if (hotel.hotelId) {
              hotelName = `Hotel ${hotel.hotelId}`;
              console.log(`✅ [Package ${i + 1}] Using hotelId for name: ${hotelName}`);
            } else if (hotel.hotel?.hotelId) {
              hotelName = `Hotel ${hotel.hotel.hotelId}`;
              console.log(`✅ [Package ${i + 1}] Using hotel.hotel.hotelId for name: ${hotelName}`);
            }
          }
          
          // v3 API structure: hotel.offers[0].price.total
          if (hotel.offers && hotel.offers.length > 0) {
            const offer = hotel.offers[0];
            
            // Get price - v3 returns price.total in the offer's currency
            hotelPrice = parseFloat(offer.price?.total || 0);
            
            // ALWAYS use customer's currency (from budget), not API currency
            const customerCurrency = currency || travelInfo.currency || 'USD';
            
            // Get dates from offer
            hotelCheckIn = offer.checkInDate || hotel.checkInDate || checkInDate;
            hotelCheckOut = offer.checkOutDate || hotel.checkOutDate || checkOutDate;
            
            // Store currency and price info (use customer's currency)
            hotel.price = {
              total: hotelPrice,
              currency: customerCurrency // Use customer's requested currency
            };
            
            console.log(`Hotel ${hotelName}: ${customerCurrency} ${hotelPrice} (customer requested: ${customerCurrency})`);
          } else if (hotel.price) {
            // Fallback for other structures
            hotelPrice = parseFloat(hotel.price.total || hotel.price.base || 0);
            hotelCheckIn = hotel.checkInDate || checkInDate;
            hotelCheckOut = hotel.checkOutDate || checkOutDate;
          } else {
            // If no price found, still show hotel details
            hotelCheckIn = hotel.checkInDate || checkInDate;
            hotelCheckOut = hotel.checkOutDate || checkOutDate;
          }
        }

        const packagePrice = flightPrice + hotelPrice + totalTransferFee;

        // Check if package exceeds budget (but still include it)
        const exceedsBudget = maxBudget ? packagePrice > maxBudget : false;

        // ALWAYS use customer's currency (from budget) - prioritize customer's requested currency
        const packageCurrency = currency || travelInfo.currency || 'USD';

        // Get hotel image from Google Places API - always try if we have hotel name and destination
        let hotelImageUrl = null;
        if (hotelName && hotelName !== 'Selected Hotel' && travelInfo.destination) {
          try {
            console.log(`📸 [Package ${i + 1}] Fetching hotel image for: ${hotelName} in ${travelInfo.destination}`);
            hotelImageUrl = await getHotelImage(hotelName, travelInfo.destination);
            if (hotelImageUrl) {
              console.log(`✅ [Package ${i + 1}] Hotel image found: ${hotelImageUrl}`);
            } else {
              console.warn(`❌ [Package ${i + 1}] No hotel image found for: ${hotelName}`);
            }
          } catch (error) {
            console.error(`❌ [Package ${i + 1}] Failed to get hotel image:`, error.message);
          }
        } else {
          console.warn(`⚠️ [Package ${i + 1}] Skipping image fetch - hotel: ${!!hotel}, hotelName: ${hotelName}, destination: ${travelInfo.destination}`);
        }

        // Generate itinerary for this package
        const itinerary = await generateItinerary(travelInfo, flight, hotel);

        // Create hotel object with imageUrl properly set at top level
        const hotelWithImage = hotel ? {
          ...hotel,
          name: hotelName,
          checkInDate: hotelCheckIn,
          checkOutDate: hotelCheckOut,
          estimated: hotel.estimated || false,
          imageUrl: hotelImageUrl // Ensure imageUrl is set at top level
        } : null;

        packages.push({
          id: `package-${i + 1}`,
          flight,
          hotel: hotelWithImage,
          transferFees: {
            ...transferFees,
            total: totalTransferFee,
            perPerson: transferFees.total
          },
          totalPrice: packagePrice,
          currency: packageCurrency,
          itinerary,
          nights: travelInfo.tripDuration || 7,
          hotelEstimated: hotel?.estimated || false,
          searchType: 'package',
          exceedsBudget: exceedsBudget,
          customerBudget: maxBudget
        });
      }

      // Check if no packages were found at all
      if (packages.length === 0) {
        throw new Error('No packages found. Please try different dates or destinations.');
      }

      return packages;
    } catch (error) {
      console.error('Error searching packages:', error);
      throw error;
    } finally {
      setIsSearchingPackages(false);
    }
  };

  // Format flight-only results for display
  const formatFlightOnlyMessage = (packages, summary) => {
    if (!packages || packages.length === 0) {
      return 'I couldn\'t find any flights matching your criteria. Let me know if you\'d like to adjust your search!';
    }

    let message = `📋 Trip Summary\n\n${summary}\n\n`;
    message += `✈️ Available Flights\n\n`;

    packages.forEach((pkg, index) => {
      const flight = pkg.flight;
      
      message += `Flight Option ${index + 1} - ${pkg.currency} ${pkg.totalPrice.toFixed(2)}\n\n`;
      
      // Show warm message if exceeds budget
      if (pkg.exceedsBudget && pkg.customerBudget) {
        const budgetDiff = pkg.totalPrice - pkg.customerBudget;
        message += `💝 *Note: To go with this flight option, you'll need to increase your budget by ${pkg.currency} ${budgetDiff.toFixed(2)}. This package will cost you ${pkg.currency} ${pkg.totalPrice.toFixed(2)} total.*\n\n`;
      }
      
      if (flight) {
        const outbound = flight.itineraries?.[0]?.segments?.[0];
        const lastSegment = flight.itineraries?.[0]?.segments;
        const inbound = lastSegment && lastSegment.length > 1 ? lastSegment[lastSegment.length - 1] : null;

        message += `✈️ Flight Details:\n`;
        if (outbound) {
          // Get airline carrier code and flight number
          const carrierCode = outbound.carrierCode || 'N/A';
          const flightNumber = outbound.number || 'N/A';
          const airlineName = getAirlineNameFallback(carrierCode);
          const fullFlightNumber = carrierCode && flightNumber ? `${carrierCode} ${flightNumber}` : 'N/A';
          
          message += `- Airline: ${airlineName} (${fullFlightNumber})\n`;
          message += `- Departure: ${outbound.departure?.iataCode || 'N/A'} → ${outbound.arrival?.iataCode || 'N/A'}\n`;
          if (outbound.departure?.at) {
            const depDate = outbound.departure.at.split('T');
            message += `- Departure Date: ${depDate[0]} at ${depDate[1]?.substring(0, 5) || 'N/A'}\n`;
          }
        }
        if (inbound) {
          // Get airline carrier code and flight number for return flight
          const carrierCode = inbound.carrierCode || 'N/A';
          const flightNumber = inbound.number || 'N/A';
          const airlineName = getAirlineNameFallback(carrierCode);
          const fullFlightNumber = carrierCode && flightNumber ? `${carrierCode} ${flightNumber}` : 'N/A';
          
          message += `- Return Airline: ${airlineName} (${fullFlightNumber})\n`;
          message += `- Return: ${inbound.departure?.iataCode || 'N/A'} → ${inbound.arrival?.iataCode || 'N/A'}\n`;
          if (inbound.departure?.at) {
            const retDate = inbound.departure.at.split('T');
            message += `- Return Date: ${retDate[0]} at ${retDate[1]?.substring(0, 5) || 'N/A'}\n`;
          }
        }
        message += `- Price: ${pkg.currency} ${parseFloat(flight.price?.total || 0).toFixed(2)}\n`;
        message += `- Travelers: ${flight.travelerPricings?.length || 1} passenger(s)\n\n`;
      }
      
      message += `---\n\n`;
    });

    message += `*All prices are approximate and subject to availability. Contact us for booking!*`;
    return message;
  };

  // Format hotel-only results for display
  const formatHotelOnlyMessage = (packages, summary) => {
    if (!packages || packages.length === 0) {
      return 'I couldn\'t find any hotels matching your criteria. Let me know if you\'d like to adjust your search!';
    }

    let message = `📋 Trip Summary\n\n${summary}\n\n`;
    message += `🏨 Available Hotels\n\n`;

    packages.forEach((pkg, index) => {
      const hotel = pkg.hotel;
      
      message += `Hotel Option ${index + 1}\n\n`;
      
      // Show warm message if exceeds budget
      if (pkg.exceedsBudget && pkg.customerBudget) {
        const budgetDiff = pkg.totalPrice - pkg.customerBudget;
        message += `💝 *Note: To go with this hotel option, you'll need to increase your budget by ${pkg.currency} ${budgetDiff.toFixed(2)}. This package will cost you ${pkg.currency} ${pkg.totalPrice.toFixed(2)} total.*\n\n`;
      }
      
      if (hotel && (hotel.name || hotel.hotel?.name || hotel.hotelId)) {
        const displayName = hotel.name || 
                           hotel.hotel?.name || 
                           (hotel.hotelId ? `Hotel ${hotel.hotelId}` : 'Selected Hotel');
        message += `🏨 Hotel Details:\n`;
        message += `- Name: ${displayName}\n`;
        
        // Show hotel image if available - check pkg.hotel.imageUrl first (where we store it)
        const imageUrl = pkg.hotel?.imageUrl || hotel.imageUrl;
        if (imageUrl) {
          console.log(`Adding hotel image to message (hotel-only ${index + 1}):`, imageUrl);
          message += `![${displayName}](${imageUrl})\n\n`;
        } else {
          console.warn(`No hotel image URL available for hotel-only ${index + 1}:`, displayName, 'Hotel object:', hotel, 'Package hotel:', pkg.hotel);
        }
        
        message += `- Check-in: ${hotel.checkInDate || pkg.hotel?.checkInDate || 'N/A'}\n`;
        message += `- Check-out: ${hotel.checkOutDate || pkg.hotel?.checkOutDate || 'N/A'}\n`;
        message += `- Nights: ${pkg.nights}\n`;
        
        // Calculate hotel price from different possible structures
        let hotelPrice = 0;
        let isEstimated = pkg.hotelEstimated || hotel.estimated || false;
        
        // v3 API structure: hotel.offers[0].price.total
        if (hotel.offers && hotel.offers.length > 0) {
          const offer = hotel.offers[0];
          hotelPrice = parseFloat(offer.price?.total || 0);
          // ALWAYS use customer's currency (from pkg.currency which is set from customer's budget)
          const displayCurrency = pkg.currency;
          
          // v3 API provides real prices, not estimates
          isEstimated = false;
          
          if (hotelPrice > 0) {
            message += `- Price: ${displayCurrency} ${hotelPrice.toFixed(2)}\n\n`;
          } else {
            message += `- Price: Contact for pricing\n\n`;
          }
        } else if (hotel.price) {
          // Fallback for other structures
          hotelPrice = parseFloat(hotel.price.total || hotel.price.base || 0);
          // ALWAYS use customer's currency (from pkg.currency which is set from customer's budget)
          const displayCurrency = pkg.currency;
          if (hotel.price.estimated) {
            isEstimated = true;
          }
          
          if (hotelPrice > 0) {
            const priceLabel = isEstimated ? 'Estimated Price' : 'Price';
            message += `- ${priceLabel}: ${displayCurrency} ${hotelPrice.toFixed(2)}${isEstimated ? ' (estimated)' : ''}\n\n`;
          } else {
            message += `- Price: Contact for pricing\n\n`;
          }
        } else {
          message += `- Price: Contact for pricing\n\n`;
        }
      }
      
      message += `---\n\n`;
    });

    message += `*All prices are approximate and subject to availability. Contact us for booking!*`;
    return message;
  };

  // Format package for display
  const formatPackageMessage = (packages, summary) => {
    if (!packages || packages.length === 0) {
      return 'I couldn\'t find any packages matching your criteria. Let me know if you\'d like to adjust your search!';
    }

    // Check search type and route to appropriate formatter
    const searchType = packages[0]?.searchType || 'package';
    
    if (searchType === 'flightOnly') {
      return formatFlightOnlyMessage(packages, summary);
    }
    
    if (searchType === 'hotelOnly') {
      return formatHotelOnlyMessage(packages, summary);
    }

    // Default: package format (flights + hotels)
    let message = `📋 Trip Summary\n\n${summary}\n\n`;
    message += `✈️ Available Packages\n\n`;

    packages.forEach((pkg, index) => {
      const flight = pkg.flight;
      const hotel = pkg.hotel;
      
      message += `Package ${index + 1} - ${pkg.currency} ${pkg.totalPrice.toFixed(2)}\n\n`;
      
      // Show warm message if exceeds budget
      if (pkg.exceedsBudget && pkg.customerBudget) {
        const budgetDiff = pkg.totalPrice - pkg.customerBudget;
        message += `💝 *Note: To go with this package, you'll need to increase your budget by ${pkg.currency} ${budgetDiff.toFixed(2)}. This package will cost you ${pkg.currency} ${pkg.totalPrice.toFixed(2)} total.*\n\n`;
      }
      
      // Flight details
      if (flight) {
        const outbound = flight.itineraries?.[0]?.segments?.[0];
        const lastSegment = flight.itineraries?.[0]?.segments;
        const inbound = lastSegment && lastSegment.length > 1 ? lastSegment[lastSegment.length - 1] : null;

        message += `✈️ Flight:\n`;
        if (outbound) {
          // Get airline carrier code and flight number
          const carrierCode = outbound.carrierCode || 'N/A';
          const flightNumber = outbound.number || 'N/A';
          const airlineName = getAirlineNameFallback(carrierCode);
          const fullFlightNumber = carrierCode && flightNumber ? `${carrierCode} ${flightNumber}` : 'N/A';
          
          message += `- Airline: ${airlineName} (${fullFlightNumber})\n`;
          message += `- Departure: ${outbound.departure?.iataCode || 'N/A'} → ${outbound.arrival?.iataCode || 'N/A'}\n`;
          if (outbound.departure?.at) {
            const depDate = outbound.departure.at.split('T');
            message += `- Date: ${depDate[0]} at ${depDate[1]?.substring(0, 5) || 'N/A'}\n`;
          }
        }
        if (inbound) {
          // Get airline carrier code and flight number for return flight
          const carrierCode = inbound.carrierCode || 'N/A';
          const flightNumber = inbound.number || 'N/A';
          const airlineName = getAirlineNameFallback(carrierCode);
          const fullFlightNumber = carrierCode && flightNumber ? `${carrierCode} ${flightNumber}` : 'N/A';
          
          message += `- Return Airline: ${airlineName} (${fullFlightNumber})\n`;
          message += `- Return: ${inbound.departure?.iataCode || 'N/A'} → ${inbound.arrival?.iataCode || 'N/A'}\n`;
          if (inbound.departure?.at) {
            const retDate = inbound.departure.at.split('T');
            message += `- Date: ${retDate[0]} at ${retDate[1]?.substring(0, 5) || 'N/A'}\n`;
          }
        }
        message += `- Price: ${pkg.currency} ${parseFloat(flight.price?.total || 0).toFixed(2)}\n\n`;
      } else {
        message += `✈️ Flight: To be confirmed\n\n`;
      }

      // Hotel details - show if hotel exists (check multiple possible structures)
      // Use pkg.hotel first (the stored hotel object), then fallback to hotel variable
      const hotelToDisplay = pkg.hotel || hotel;
      if (hotelToDisplay) {
        // Get hotel name from various possible structures
        const displayName = hotelToDisplay.name || 
                           hotelToDisplay.hotel?.name || 
                           (hotelToDisplay.hotelId ? `Hotel ${hotelToDisplay.hotelId}` : 'Selected Hotel');
        
        // Only show hotel section if we have at least a name or hotelId
        if (displayName !== 'Selected Hotel' || hotelToDisplay.hotelId || hotelToDisplay.hotel?.hotelId) {
          message += `🏨 Hotel:\n`;
          message += `- Name: ${displayName}\n`;
          
          // Show hotel address if available
          const hotelAddress = hotelToDisplay.hotel?.address || hotelToDisplay.address;
          if (hotelAddress) {
            if (hotelAddress.lines && hotelAddress.lines.length > 0) {
              message += `- Address: ${hotelAddress.lines.join(', ')}\n`;
            } else if (hotelAddress.cityName) {
              message += `- Location: ${hotelAddress.cityName}${hotelAddress.countryCode ? `, ${hotelAddress.countryCode}` : ''}\n`;
            }
          }
          
          // Show hotel rating if available
          if (hotelToDisplay.hotel?.rating) {
            message += `- Rating: ${hotelToDisplay.hotel.rating} ⭐\n`;
          }
          
          // Show hotel image if available - check pkg.hotel.imageUrl first (where we store it)
          const imageUrl = pkg.hotel?.imageUrl || hotelToDisplay.imageUrl;
          if (imageUrl) {
            console.log(`Adding hotel image to message (package ${index + 1}):`, imageUrl);
            message += `![${displayName}](${imageUrl})\n\n`;
          } else {
            console.warn(`No hotel image URL available for package ${index + 1} (package):`, displayName, 'Hotel object:', hotelToDisplay);
          }
          
          message += `- Check-in: ${hotelToDisplay.checkInDate || pkg.hotel?.checkInDate || 'N/A'}\n`;
          message += `- Check-out: ${hotelToDisplay.checkOutDate || pkg.hotel?.checkOutDate || 'N/A'}\n`;
          message += `- Nights: ${pkg.nights}\n`;
          
          // Calculate hotel price from different possible structures
          let hotelPrice = 0;
          let isEstimated = pkg.hotelEstimated || hotelToDisplay.estimated || false;
          
          // v3 API structure: hotel.offers[0].price.total
          if (hotelToDisplay.offers && hotelToDisplay.offers.length > 0) {
            const offer = hotelToDisplay.offers[0];
            hotelPrice = parseFloat(offer.price?.total || 0);
            // ALWAYS use customer's currency (from pkg.currency which is set from customer's budget)
            const displayCurrency = pkg.currency;
            
            // v3 API provides real prices, not estimates
            isEstimated = false;
            
            if (hotelPrice > 0) {
              message += `- Price: ${displayCurrency} ${hotelPrice.toFixed(2)}\n\n`;
            } else {
              message += `- Price: Contact for pricing\n\n`;
            }
          } else if (hotelToDisplay.price) {
            // Fallback for other structures
            hotelPrice = parseFloat(hotelToDisplay.price.total || hotelToDisplay.price.base || 0);
            // ALWAYS use customer's currency (from pkg.currency which is set from customer's budget)
            const displayCurrency = pkg.currency;
            if (hotelToDisplay.price.estimated) {
              isEstimated = true;
            }
            
            if (hotelPrice > 0) {
              const priceLabel = isEstimated ? 'Estimated Price' : 'Price';
              message += `- ${priceLabel}: ${displayCurrency} ${hotelPrice.toFixed(2)}${isEstimated ? ' (estimated)' : ''}\n\n`;
            } else {
              message += `- Price: Contact for pricing\n\n`;
            }
          } else {
            message += `- Price: Contact for pricing\n\n`;
          }
        } else {
          // Only show "To be confirmed" if we truly have no hotel data
          message += `🏨 Hotel: To be confirmed\n\n`;
        }
      } else {
        // Only show "To be confirmed" if we truly have no hotel data
        message += `🏨 Hotel: To be confirmed\n\n`;
      }

      // Transfer fees
      message += `🚗 Transfers:\n`;
      message += `- Airport to Hotel: ${pkg.currency} ${pkg.transferFees.airportToHotel.toFixed(2)} per person\n`;
      message += `- Hotel to Airport: ${pkg.currency} ${pkg.transferFees.hotelToAirport.toFixed(2)} per person\n`;
      message += `- Total Transfer Fee: ${pkg.currency} ${pkg.transferFees.total.toFixed(2)}\n\n`;

      // Itinerary
      message += `📅 Itinerary:\n${pkg.itinerary}\n\n`;
      message += `---\n\n`;
    });

    message += `*All prices are approximate and subject to availability. Contact us for booking!*`;

    return message;
  };

  return (
    <div className="chat-container">
      {/* Mobile Menu Button */}
      <button 
        className="mobile-menu-btn"
        onClick={() => setSidebarOpen(!sidebarOpen)}
        aria-label="Toggle menu"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <path d="M2 5H18M2 10H18M2 15H18" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      </button>

      {/* Sidebar Overlay for Mobile */}
      {sidebarOpen && (
        <div 
          className="sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <div className={`chat-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <button className="new-chat-btn" onClick={handleNewChat}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M8 2V14M2 8H14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          </svg>
          New Chat
        </button>
        
        <div className="chat-history">
          <div className="history-title">Recent</div>
          {chatHistory.map(chat => (
            <div
              key={chat.id}
              className={`history-item ${activeChatId === chat.id ? 'active' : ''}`}
              onClick={() => {
                setActiveChatId(chat.id);
                setSidebarOpen(false); // Close sidebar on mobile
              }}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M2 3H14V13H2V3Z" stroke="currentColor" strokeWidth="1.5" fill="none"/>
                <path d="M5 6H11M5 9H9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
              <span>{chat.title}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="chat-main">
        <div className="chat-messages">
          {messages.map((message) => (
            <div key={message.id} className={`message ${message.role}`}>
              <div className="message-avatar">
                {message.role === 'user' ? (
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M10 10C12.7614 10 15 7.76142 15 5C15 2.23858 12.7614 0 10 0C7.23858 0 5 2.23858 5 5C5 7.76142 7.23858 10 10 10Z" fill="currentColor"/>
                    <path d="M10 12C5.58172 12 2 14.6863 2 18V20H18V18C18 14.6863 14.4183 12 10 12Z" fill="currentColor"/>
                  </svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M10 0C4.477 0 0 4.477 0 10C0 15.523 4.477 20 10 20C15.523 20 20 15.523 20 10C20 4.477 15.523 0 10 0ZM10 18C5.589 18 2 14.411 2 10C2 5.589 5.589 2 10 2C14.411 2 18 5.589 18 10C18 14.411 14.411 18 10 18Z" fill="currentColor"/>
                    <path d="M8 6H12V8H8V6ZM8 10H12V12H8V10Z" fill="currentColor"/>
                  </svg>
                )}
              </div>
              <div className="message-content">
                <div className="message-text" style={{ whiteSpace: 'pre-wrap' }}>
                  {(() => {
                    // IMPORTANT: Extract images FIRST before processing markdown
                    // This prevents URLs from being corrupted by markdown processing
                    const parts = [];
                    let remaining = message.content;
                    let key = 0;
                    
                    while (remaining.length > 0) {
                      // Look for markdown image: ![alt](url) - extract BEFORE markdown processing
                      const imageMatch = remaining.match(/!\[([^\]]*)\]\(([^)]+)\)/);
                      
                      if (imageMatch) {
                        const beforeImage = remaining.substring(0, imageMatch.index);
                        const [, alt, url] = imageMatch;
                        const afterImage = remaining.substring(imageMatch.index + imageMatch[0].length);
                        
                        // Process text before image (remove markdown formatting)
                        if (beforeImage) {
                          let processedText = beforeImage
                            .replace(/\*\*(.*?)\*\*/g, '$1')  // Remove **bold**
                            .replace(/__(.*?)__/g, '$1')      // Remove __bold__
                            .replace(/\*(.*?)\*/g, '$1')      // Remove *bold*
                            .replace(/_(.*?)_/g, '$1');       // Remove _bold_ (but only if not in URLs)
                          parts.push(<span key={key++}>{processedText}</span>);
                        }
                        
                        // Add image with ORIGINAL URL (not processed)
                        // Use unique key to prevent React from reusing image elements
                        const imageKey = `img-${message.id}-${key}-${Date.now()}`;
                        const originalUrl = url; // Store original URL
                        
                        parts.push(
                          <img 
                            key={imageKey}
                            src={originalUrl} 
                            alt={alt || 'Hotel image'} 
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            style={{ 
                              maxWidth: '100%', 
                              maxHeight: '400px',
                              minHeight: '200px',
                              width: 'auto',
                              height: 'auto', 
                              borderRadius: '8px',
                              margin: '10px 0',
                              display: 'block',
                              objectFit: 'cover',
                              boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                              backgroundColor: '#f0f0f0'
                            }} 
                            onError={(e) => {
                              const img = e.target;
                              // Only retry once
                              if (!img.dataset.retried) {
                                console.warn('⚠️ Hotel image failed to load, will retry:', originalUrl.substring(0, 80) + '...');
                                img.dataset.retried = 'true';
                                // Force reload by changing src slightly
                                img.src = originalUrl + (originalUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
                              } else {
                                // If retry also failed, show placeholder
                                console.error('❌ Hotel image failed after retry:', originalUrl.substring(0, 80) + '...');
                                img.style.display = 'block';
                                img.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAwIiBoZWlnaHQ9IjMwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZGRkIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCIgZm9udC1zaXplPSIxOCIgZmlsbD0iIzk5OSIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZHk9Ii4zZW0iPkltYWdlIG5vdCBhdmFpbGFibGU8L3RleHQ+PC9zdmc+';
                                img.alt = 'Hotel image not available';
                              }
                            }}
                            onLoad={(e) => {
                              console.log('✅ Hotel image loaded successfully for package');
                              // Ensure image is visible
                              e.target.style.display = 'block';
                            }}
                          />
                        );
                        
                        remaining = afterImage;
                      } else {
                        // No more images, process remaining text
                        let processedText = remaining
                          .replace(/\*\*(.*?)\*\*/g, '$1')  // Remove **bold**
                          .replace(/__(.*?)__/g, '$1')      // Remove __bold__
                          .replace(/\*(.*?)\*/g, '$1')      // Remove *bold*
                          .replace(/_(.*?)_/g, '$1');       // Remove _bold_
                        parts.push(<span key={key++}>{processedText}</span>);
                        break;
                      }
                    }
                    
                    return parts.length > 0 ? parts : message.content;
                  })()}
                </div>
                <div className="message-time">{formatTime(message.timestamp)}</div>
              </div>
            </div>
          ))}
          
          {(isTyping || isSearchingPackages) && (
            <div className="message assistant typing">
              <div className="message-avatar">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M10 0C4.477 0 0 4.477 0 10C0 15.523 4.477 20 10 20C15.523 20 20 15.523 20 10C20 4.477 15.523 0 10 0ZM10 18C5.589 18 2 14.411 2 10C2 5.589 5.589 2 10 2C14.411 2 18 5.589 18 10C18 14.411 14.411 18 10 18Z" fill="currentColor"/>
                  <path d="M8 6H12V8H8V6ZM8 10H12V12H8V10Z" fill="currentColor"/>
                </svg>
              </div>
              <div className="message-content">
                <div className="typing-indicator">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Submit Details Form - Show when user wants to book */}
        {showSubmitForm && selectedPackage && (
          <div className="submit-details-form" style={{
            margin: '20px',
            padding: '20px',
            backgroundColor: '#2a2a2a',
            borderRadius: '12px',
            border: '1px solid #444'
          }}>
            <h3 style={{ color: '#fff', marginBottom: '15px', fontSize: '18px' }}>
              📋 Submit Your Details
            </h3>
            <p style={{ color: '#ccc', marginBottom: '15px', fontSize: '14px' }}>
              Submit your details to us. Our representative will call you and will book this package for you.
            </p>
            <div style={{ marginBottom: '15px' }}>
              <input
                type="text"
                placeholder="Your Full Name *"
                value={customerDetails.name}
                onChange={(e) => setCustomerDetails({...customerDetails, name: e.target.value})}
                style={{
                  width: '100%',
                  padding: '12px',
                  marginBottom: '10px',
                  borderRadius: '8px',
                  border: '1px solid #555',
                  backgroundColor: '#1a1a1a',
                  color: '#fff',
                  fontSize: '14px',
                  boxSizing: 'border-box'
                }}
              />
              <input
                type="email"
                placeholder="Your Email *"
                value={customerDetails.email}
                onChange={(e) => setCustomerDetails({...customerDetails, email: e.target.value})}
                style={{
                  width: '100%',
                  padding: '12px',
                  marginBottom: '10px',
                  borderRadius: '8px',
                  border: '1px solid #555',
                  backgroundColor: '#1a1a1a',
                  color: '#fff',
                  fontSize: '14px',
                  boxSizing: 'border-box'
                }}
              />
              <input
                type="tel"
                placeholder="Your Phone Number *"
                value={customerDetails.phone}
                onChange={(e) => setCustomerDetails({...customerDetails, phone: e.target.value})}
                style={{
                  width: '100%',
                  padding: '12px',
                  marginBottom: '15px',
                  borderRadius: '8px',
                  border: '1px solid #555',
                  backgroundColor: '#1a1a1a',
                  color: '#fff',
                  fontSize: '14px',
                  boxSizing: 'border-box'
                }}
              />
            </div>
            <button
              onClick={async () => {
                if (!customerDetails.name || !customerDetails.email || !customerDetails.phone) {
                  alert('Please fill in all required fields (Name, Email, Phone)');
                  return;
                }
                
                try {
                  // Save to Firestore
                  const bookingData = {
                    // Customer Details
                    customerName: customerDetails.name,
                    customerEmail: customerDetails.email,
                    customerPhone: customerDetails.phone,
                    
                    // Package Details
                    packageId: selectedPackage.id,
                    packageType: selectedPackage.searchType || 'package',
                    totalPrice: selectedPackage.totalPrice,
                    currency: selectedPackage.currency,
                    nights: selectedPackage.nights,
                    
                    // Flight Details (save full flight object for reference)
                    flight: selectedPackage.flight ? {
                      price: selectedPackage.flight.price?.total || null,
                      currency: selectedPackage.flight.price?.currency || null,
                      departure: selectedPackage.flight.itineraries?.[0]?.segments?.[0]?.departure?.iataCode || null,
                      arrival: selectedPackage.flight.itineraries?.[0]?.segments?.[0]?.arrival?.iataCode || null,
                      departureDate: selectedPackage.flight.itineraries?.[0]?.segments?.[0]?.departure?.at || null,
                      returnDate: selectedPackage.flight.itineraries?.[0]?.segments?.[selectedPackage.flight.itineraries[0].segments.length - 1]?.arrival?.at || null,
                      carrierCode: selectedPackage.flight.itineraries?.[0]?.segments?.[0]?.carrierCode || null,
                      flightNumber: selectedPackage.flight.itineraries?.[0]?.segments?.[0]?.number || null,
                      // Save full flight data for reference
                      fullFlightData: selectedPackage.flight
                    } : null,
                    
                    // Hotel Details (save full hotel object for reference)
                    hotel: selectedPackage.hotel ? {
                      name: selectedPackage.hotel.name || selectedPackage.hotel.hotel?.name || null,
                      hotelId: selectedPackage.hotel.hotelId || selectedPackage.hotel.hotel?.hotelId || null,
                      price: selectedPackage.hotel.price?.total || selectedPackage.hotel.offers?.[0]?.price?.total || null,
                      currency: selectedPackage.hotel.price?.currency || selectedPackage.hotel.offers?.[0]?.price?.currency || null,
                      checkInDate: selectedPackage.hotel.checkInDate || null,
                      checkOutDate: selectedPackage.hotel.checkOutDate || null,
                      imageUrl: selectedPackage.hotel.imageUrl || null,
                      address: selectedPackage.hotel.hotel?.address || selectedPackage.hotel.address || null,
                      // Save full hotel data for reference
                      fullHotelData: selectedPackage.hotel
                    } : null,
                    
                    // Transfer Fees
                    transferFees: selectedPackage.transferFees || null,
                    
                    // Travel Info
                    destination: lastTravelInfo?.destination || null,
                    departureCity: lastTravelInfo?.departureCity || null,
                    adults: lastTravelInfo?.adults || 1,
                    children: lastTravelInfo?.children || 0,
                    
                    // Status
                    status: 'pending', // pending, confirmed, cancelled
                    submittedAt: serverTimestamp(),
                    createdAt: serverTimestamp()
                  };
                  
                  // Save to Firestore collection 'bookings'
                  const docRef = await addDoc(collection(db, 'bookings'), bookingData);
                  console.log('✅ Booking saved to Firestore with ID:', docRef.id);
                  
                  // Send confirmation email via backend
                  try {
                    // Helper function to format date
                    const formatDate = (dateString) => {
                      if (!dateString) return 'N/A';
                      try {
                        const date = new Date(dateString);
                        return date.toLocaleDateString('en-US', { 
                          weekday: 'short', 
                          year: 'numeric', 
                          month: 'short', 
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        });
                      } catch {
                        return dateString;
                      }
                    };

                    // Get airline names for flights (before building email)
                    let outboundAirline = 'N/A';
                    let returnAirline = 'N/A';
                    if (selectedPackage.flight) {
                      const outboundSegment = selectedPackage.flight.itineraries?.[0]?.segments?.[0];
                      const returnSegment = selectedPackage.flight.itineraries?.[1]?.segments?.[0] || 
                                          (selectedPackage.flight.itineraries?.[0]?.segments?.length > 1 ? 
                                           selectedPackage.flight.itineraries[0].segments.slice(-1)[0] : null);
                      
                      if (outboundSegment?.carrierCode) {
                        try {
                          outboundAirline = await getAirlineName(outboundSegment.carrierCode, selectedPackage.flight.references?.airlines);
                        } catch {
                          outboundAirline = outboundSegment.carrierCode;
                        }
                      }
                      if (returnSegment?.carrierCode) {
                        try {
                          returnAirline = await getAirlineName(returnSegment.carrierCode, selectedPackage.flight.references?.airlines);
                        } catch {
                          returnAirline = returnSegment.carrierCode;
                        }
                      }
                    }

                    const emailSubject = `Booking Confirmation - ${bookingData.destination || 'Your Trip'}`;
                    
                    // Build flight details section with ALL segments
                    let flightDetailsHtml = '';
                    if (selectedPackage.flight) {
                      const itineraries = selectedPackage.flight.itineraries || [];
                      let allFlightsHtml = '';
                      
                      // Process all itineraries and segments
                      for (let idx = 0; idx < itineraries.length; idx++) {
                        const itinerary = itineraries[idx];
                        const flightType = idx === 0 ? 'Outbound' : 'Return';
                        const segments = itinerary.segments || [];
                        
                        for (let segIdx = 0; segIdx < segments.length; segIdx++) {
                          const segment = segments[segIdx];
                          let segmentAirline = 'N/A';
                          if (segment.carrierCode) {
                            try {
                              segmentAirline = await getAirlineName(segment.carrierCode, selectedPackage.flight.references?.airlines);
                            } catch {
                              segmentAirline = segment.carrierCode;
                            }
                          }
                          
                          allFlightsHtml += `
                            <div style="margin-bottom: 15px; padding: 10px; background-color: #ffffff; border-left: 3px solid #6366f1;">
                              <p style="margin: 0 0 5px 0;"><strong>${flightType} Flight ${segments.length > 1 ? `Segment ${segIdx + 1}` : ''}:</strong></p>
                              <p style="margin: 3px 0; padding-left: 15px;">
                                <strong>Airline:</strong> ${segmentAirline} (${segment.carrierCode} ${segment.number})<br>
                                <strong>Departure:</strong> ${formatDate(segment.departure?.at)} from ${segment.departure?.iataCode || 'N/A'} ${segment.departure?.terminal ? `Terminal ${segment.departure.terminal}` : ''}<br>
                                <strong>Arrival:</strong> ${formatDate(segment.arrival?.at)} to ${segment.arrival?.iataCode || 'N/A'} ${segment.arrival?.terminal ? `Terminal ${segment.arrival.terminal}` : ''}<br>
                                ${segment.duration ? `<strong>Duration:</strong> ${segment.duration.replace('PT', '').replace('H', 'h ').replace('M', 'm')}</strong><br>` : ''}
                              </p>
                            </div>
                          `;
                        }
                      }
                      
                      flightDetailsHtml = `
                        <h4 style="color: #6366f1; margin-top: 20px;">✈️ Complete Flight Details</h4>
                        <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 10px 0;">
                          ${allFlightsHtml}
                          <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #ddd;">
                            <p style="margin: 5px 0;"><strong>Total Flight Price:</strong> ${selectedPackage.flight.price?.currency || bookingData.currency} ${selectedPackage.flight.price?.total ? parseFloat(selectedPackage.flight.price.total).toFixed(2) : 'N/A'}</p>
                            ${selectedPackage.flight.travelerPricings ? `<p style="margin: 5px 0;"><strong>Travelers:</strong> ${selectedPackage.flight.travelerPricings.length} passenger(s)</p>` : ''}
                          </div>
                        </div>
                      `;
                    }

                    // Build hotel details section with complete information
                    let hotelDetailsHtml = '';
                    if (selectedPackage.hotel) {
                      const hotelName = selectedPackage.hotel.name || selectedPackage.hotel.hotel?.name || 'N/A';
                      const hotelData = selectedPackage.hotel.hotel || {};
                      const hotelAddress = hotelData.address || selectedPackage.hotel.address || {};
                      const addressLines = hotelAddress.lines || [];
                      const addressStr = addressLines.length > 0 ? addressLines.join(', ') : 
                                        (hotelAddress.cityName ? `${hotelAddress.cityName}, ${hotelAddress.countryCode || ''}` : 'N/A');
                      const postalCode = hotelAddress.postalCode || '';
                      const fullAddress = addressStr + (postalCode ? ` ${postalCode}` : '');
                      
                      // Get hotel offers/amenities if available
                      const offers = selectedPackage.hotel.offers || [];
                      const roomType = offers[0]?.room?.type || offers[0]?.room?.description || 'Standard Room';
                      const bedType = offers[0]?.room?.bed || 'N/A';
                      
                      hotelDetailsHtml = `
                        <h4 style="color: #6366f1; margin-top: 20px;">🏨 Complete Hotel Details</h4>
                        <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 10px 0;">
                          ${selectedPackage.hotel.imageUrl ? `
                            <div style="margin-bottom: 15px;">
                              <img src="${selectedPackage.hotel.imageUrl}" alt="${hotelName}" style="max-width: 100%; border-radius: 8px; height: auto; box-shadow: 0 2px 8px rgba(0,0,0,0.1);" />
                            </div>
                          ` : ''}
                          <p style="margin: 8px 0;"><strong>Hotel Name:</strong> ${hotelName}</p>
                          ${hotelData.hotelId ? `<p style="margin: 8px 0;"><strong>Hotel ID:</strong> ${hotelData.hotelId}</p>` : ''}
                          ${fullAddress !== 'N/A' ? `<p style="margin: 8px 0;"><strong>Address:</strong> ${fullAddress}</p>` : ''}
                          ${hotelData.rating ? `<p style="margin: 8px 0;"><strong>Rating:</strong> ${hotelData.rating} ⭐</p>` : ''}
                          <p style="margin: 8px 0;"><strong>Check-in Date:</strong> ${formatDate(selectedPackage.hotel.checkInDate)}</p>
                          <p style="margin: 8px 0;"><strong>Check-out Date:</strong> ${formatDate(selectedPackage.hotel.checkOutDate)}</p>
                          <p style="margin: 8px 0;"><strong>Duration:</strong> ${bookingData.nights} night(s)</p>
                          ${roomType !== 'Standard Room' ? `<p style="margin: 8px 0;"><strong>Room Type:</strong> ${roomType}</p>` : ''}
                          ${bedType !== 'N/A' ? `<p style="margin: 8px 0;"><strong>Bed Type:</strong> ${bedType}</p>` : ''}
                          <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #ddd;">
                            <p style="margin: 5px 0;"><strong>Total Hotel Price:</strong> ${selectedPackage.hotel.price?.currency || bookingData.currency} ${selectedPackage.hotel.price?.total ? parseFloat(selectedPackage.hotel.price.total).toFixed(2) : 'N/A'}</p>
                            ${selectedPackage.hotel.price?.base ? `<p style="margin: 5px 0;"><strong>Base Price:</strong> ${selectedPackage.hotel.price.currency || bookingData.currency} ${parseFloat(selectedPackage.hotel.price.base).toFixed(2)}</p>` : ''}
                            ${selectedPackage.hotel.estimated ? `<p style="margin: 5px 0; color: #ff9800;"><em>*Price is estimated</em></p>` : ''}
                          </div>
                        </div>
                      `;
                    }

                    // Build transfer fees section
                    let transferDetailsHtml = '';
                    if (selectedPackage.transferFees && selectedPackage.transferFees.total > 0) {
                      transferDetailsHtml = `
                        <h4 style="color: #6366f1; margin-top: 20px;">🚗 Transfer Fees</h4>
                        <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 10px 0;">
                          <p style="margin: 5px 0;"><strong>Total Transfer Fees:</strong> ${bookingData.currency} ${selectedPackage.transferFees.total ? parseFloat(selectedPackage.transferFees.total).toFixed(2) : '0.00'}</p>
                        </div>
                      `;
                    }

                    // Build itinerary section with better formatting
                    let itineraryHtml = '';
                    if (selectedPackage.itinerary) {
                      // Convert markdown-style formatting to HTML for better email display
                      let formattedItinerary = selectedPackage.itinerary
                        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>') // Bold
                        .replace(/\*(.*?)\*/g, '<em>$1</em>') // Italic
                        .replace(/^### (.*$)/gim, '<h5 style="color: #6366f1; margin-top: 15px; margin-bottom: 8px;">$1</h5>') // H3
                        .replace(/^## (.*$)/gim, '<h4 style="color: #6366f1; margin-top: 20px; margin-bottom: 10px;">$1</h4>') // H2
                        .replace(/^# (.*$)/gim, '<h3 style="color: #6366f1; margin-top: 25px; margin-bottom: 12px;">$1</h3>') // H1
                        .replace(/\n\n/g, '</p><p style="margin: 8px 0;">') // Paragraphs
                        .replace(/\n/g, '<br>'); // Line breaks
                      
                      // Wrap in paragraph tags
                      formattedItinerary = '<p style="margin: 8px 0;">' + formattedItinerary + '</p>';
                      
                      itineraryHtml = `
                        <h4 style="color: #6366f1; margin-top: 20px;">📅 Complete Day-by-Day Itinerary</h4>
                        <div style="background-color: #f9f9f9; padding: 20px; border-radius: 8px; margin: 10px 0; line-height: 1.6; color: #333;">
                          ${formattedItinerary}
                        </div>
                      `;
                    }

                    const emailHtml = `
                      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                        <h2 style="color: #6366f1;">🎉 Thank You for Your Booking Request!</h2>
                        <p>Dear ${customerDetails.name},</p>
                        <p>We've received your booking request and our representative will call you at <strong>${customerDetails.phone}</strong> within 24 hours to confirm and book this package for you.</p>
                        
                        <h3 style="color: #333; margin-top: 30px; border-bottom: 2px solid #6366f1; padding-bottom: 10px;">📋 Complete Package Details</h3>
                        
                        <div style="background-color: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
                          <p style="margin: 5px 0;"><strong>Package Type:</strong> ${bookingData.packageType}</p>
                          <p style="margin: 5px 0;"><strong>Duration:</strong> ${bookingData.nights} nights</p>
                          ${bookingData.destination ? `<p style="margin: 5px 0;"><strong>Destination:</strong> ${bookingData.destination}</p>` : ''}
                          ${bookingData.departureCity ? `<p style="margin: 5px 0;"><strong>Departure City:</strong> ${bookingData.departureCity}</p>` : ''}
                          <p style="margin: 5px 0;"><strong>Adults:</strong> ${bookingData.adults || 1}</p>
                          ${bookingData.children > 0 ? `<p style="margin: 5px 0;"><strong>Children:</strong> ${bookingData.children}</p>` : ''}
                        </div>

                        ${flightDetailsHtml}
                        ${hotelDetailsHtml}
                        ${transferDetailsHtml}
                        ${itineraryHtml}

                        <div style="background-color: #e8f4f8; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #6366f1;">
                          <h3 style="color: #333; margin-top: 0;">💰 Total Package Price</h3>
                          <p style="font-size: 24px; font-weight: bold; color: #6366f1; margin: 10px 0;">
                            ${bookingData.currency} ${bookingData.totalPrice.toFixed(2)}
                          </p>
                        </div>
                        
                        <p style="margin-top: 30px; color: #666;">We're excited to help you with your trip! 🌍✈️</p>
                        <p>Best regards,<br><strong>Tourasco Escapes Team</strong></p>
                      </div>
                    `;

                    console.log('📧 Attempting to send email to:', customerDetails.email);
                    console.log('📧 Backend URL:', `${config.backendUrl}/api/send-email`);
                    console.log('📧 Booking data being sent:', {
                      hasFlight: !!bookingData.flight,
                      hasHotel: !!bookingData.hotel,
                      hasItinerary: !!selectedPackage.itinerary,
                      flightKeys: bookingData.flight ? Object.keys(bookingData.flight) : [],
                      hotelKeys: bookingData.hotel ? Object.keys(bookingData.hotel) : [],
                      itineraryLength: selectedPackage.itinerary ? selectedPackage.itinerary.length : 0
                    });
                    
                    const emailPayload = {
                      to: customerDetails.email,
                      subject: emailSubject,
                      html: emailHtml,
                      bookingData: {
                        customerName: customerDetails.name,
                        customerEmail: customerDetails.email,
                        customerPhone: customerDetails.phone,
                        packageType: bookingData.packageType,
                        totalPrice: bookingData.totalPrice,
                        currency: bookingData.currency,
                        nights: bookingData.nights,
                        destination: bookingData.destination,
                        departureCity: bookingData.departureCity,
                        adults: bookingData.adults,
                        children: bookingData.children,
                        // Send full flight and hotel data for admin email
                        flight: bookingData.flight,
                        hotel: bookingData.hotel,
                        transferFees: bookingData.transferFees,
                        itinerary: selectedPackage.itinerary || null
                      }
                    };
                    
                    console.log('📧 Email payload bookingData:', {
                      hasFlight: !!emailPayload.bookingData.flight,
                      hasHotel: !!emailPayload.bookingData.hotel,
                      hasItinerary: !!emailPayload.bookingData.itinerary,
                      flightHasFullData: !!(emailPayload.bookingData.flight?.fullFlightData),
                      hotelHasFullData: !!(emailPayload.bookingData.hotel?.fullHotelData)
                    });
                    
                    const emailResponse = await fetch(`${config.backendUrl}/api/send-email`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json'
                      },
                      body: JSON.stringify(emailPayload)
                    });

                    const emailResult = await emailResponse.json().catch(() => ({ error: 'Failed to parse response' }));
                    
                    if (emailResponse.ok) {
                      console.log('✅ Confirmation email sent successfully:', emailResult);
                    } else {
                      console.error('❌ Failed to send email. Status:', emailResponse.status);
                      console.error('❌ Error details:', emailResult);
                    }
                  } catch (emailError) {
                    console.error('❌ Error sending email:', emailError);
                    console.error('❌ Error details:', emailError.message);
                    // Don't fail the booking if email fails
                  }
                  
                  // Submit details
                  const submitMessage = {
                    id: Date.now() + 400,
                    role: 'assistant',
                    content: `✅ Thank you ${customerDetails.name}! Your details have been submitted successfully.\n\nOur representative will call you at ${customerDetails.phone} within 24 hours to confirm and book this package for you.\n\n📧 A confirmation email has been sent to ${customerDetails.email}.\n\nWe're excited to help you with your trip! 🌍✈️`,
                    timestamp: new Date()
                  };
                  setMessages(prev => [...prev, submitMessage]);
                  setShowSubmitForm(false);
                  setCustomerDetails({ name: '', email: '', phone: '' });
                  setSelectedPackage(null);
                  
                } catch (error) {
                  console.error('❌ Error saving to Firestore:', error);
                  // Still show success message to user, but log the error
                  const submitMessage = {
                    id: Date.now() + 400,
                    role: 'assistant',
                    content: `✅ Thank you ${customerDetails.name}! Your details have been submitted successfully.\n\nOur representative will call you at ${customerDetails.phone} within 24 hours to confirm and book this package for you.\n\n📧 A confirmation email has been sent to ${customerDetails.email}.\n\nWe're excited to help you with your trip! 🌍✈️`,
                    timestamp: new Date()
                  };
                  setMessages(prev => [...prev, submitMessage]);
                  setShowSubmitForm(false);
                  setCustomerDetails({ name: '', email: '', phone: '' });
                  setSelectedPackage(null);
                }
              }}
              style={{
                width: '100%',
                padding: '12px 24px',
                backgroundColor: '#6366f1',
                color: '#fff',
                border: 'none',
                borderRadius: '8px',
                fontSize: '16px',
                fontWeight: '600',
                cursor: 'pointer',
                transition: 'background-color 0.2s'
              }}
              onMouseOver={(e) => e.target.style.backgroundColor = '#4f46e5'}
              onMouseOut={(e) => e.target.style.backgroundColor = '#6366f1'}
            >
              Submit Details
            </button>
            <button
              onClick={() => {
                setShowSubmitForm(false);
                setCustomerDetails({ name: '', email: '', phone: '' });
                setSelectedPackage(null);
              }}
              style={{
                width: '100%',
                padding: '8px',
                marginTop: '10px',
                backgroundColor: 'transparent',
                color: '#999',
                border: 'none',
                fontSize: '14px',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
          </div>
        )}

        {/* Input Area */}
        <div className="chat-input-container">
          <div className="chat-input-wrapper">
            <textarea
              ref={inputRef}
              className="chat-input"
              value={inputValue}
              onChange={(e) => {
                setInputValue(e.target.value);
                // Auto-resize textarea
                e.target.style.height = 'auto';
                e.target.style.height = e.target.scrollHeight + 'px';
              }}
              onKeyPress={handleKeyPress}
              placeholder="Message AIWA..."
              rows="1"
              disabled={isTyping || showSubmitForm}
            />
            <button
              className="send-button"
              onClick={handleSend}
              disabled={!inputValue.trim() || isTyping || showSubmitForm}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M1.5 8L14.5 1M14.5 15L1.5 8M14.5 1L14.5 15L1.5 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
          <div className="input-footer">
            AIWA can make mistakes. Check important info.
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatInterface;

