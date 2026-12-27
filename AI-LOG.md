AI-LOG

1. Which tool and model did you use?

I used OpenCode Desktop for building my project.
The provider shown was OpenCode.
The model I used was DeepSeek V4.1 Flash 1214 Free.
[Hugging Face model link](https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1214) (MIT licence).

2. Which prompt helped you the most, and why?

A small part of the prompt I found most useful:

Inspect the existing frontend, backend, GitHub issue data, and tests before making changes.

Reuse the existing code and project structure instead of rebuilding everything.

Add the AI Contribution Explainer using OpenRouter. Keep the API key safe on the server and make sure it is never exposed in frontend code.

Test the feature using mocked responses and make sure the existing features still work.

I found this prompt useful because it clearly explained what I wanted to build and helped guide the AI to follow the existing project structure, protect the API key, and test everything properly.

3. When was the AI wrong? How did you find out, and what did you do?

During my first test of the Explain feature, the OpenRouter request did not return a proper explanation.

I noticed this when I tried the feature in my browser. With further AI assistance, the implementation was improved to handle incomplete and incorrect responses. After that, I tested it again and got a proper explanation.

4. Which important decision did you make yourself, and why?

I decided what I wanted ContributeGuide to do and which features would be useful for beginners. I also wanted the main features to work without depending on an AI service, so repository analysis, beginner issue finding, and the contribution roadmap work independently of AI. The AI Contribution Explainer was added as a bonus feature.