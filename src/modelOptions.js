export const MODEL_OPTIONS = {
  chat: [
    {
      label: '멀티모달 대화 / 추론',
      value: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      description: '대화, 분석, 기획, 멀티모달 추론'
    },
    {
      label: '영상/이미지 장면 분석',
      value: 'nvidia/cosmos3-nano-reasoner',
      description: '이미지와 영상 장면 이해, 상황 추론'
    }
  ],

  coding: [
    {
      label: '멀티모달 코딩 / 추론',
      value: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      description: '코딩 요청, 오류 분석, 앱 제작 지원'
    }
  ],

  imageGeneration: [
    {
      label: 'Stable Diffusion XL',
      value: 'stabilityai/stable-diffusion-xl',
      description: 'NVIDIA 공식 이미지 생성 엔드포인트'
    }
  ],

  vision: [
    {
      label: 'Llama 3.2 Vision 90B',
      value: 'meta/llama-3.2-90b-vision-instruct',
      description: 'NVIDIA 공식 Vision 채팅 엔드포인트'
    }
  ],

  video: [
    {
      label: 'Stable Video Diffusion',
      value: 'stabilityai/stable-video-diffusion',
      description: 'NVIDIA 공식 이미지 영상화 엔드포인트'
    }
  ],

  ocr: [
    {
      label: 'Llama 3.2 Vision OCR',
      value: 'meta/llama-3.2-90b-vision-instruct',
      description: '문서와 이미지 텍스트 추출'
    }
  ]
};

export const DEFAULT_MODEL_SELECTION = {
  chat: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  coding: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  imageGeneration: 'stabilityai/stable-diffusion-xl',
  vision: 'meta/llama-3.2-90b-vision-instruct',
  video: 'stabilityai/stable-video-diffusion',
  ocr: 'meta/llama-3.2-90b-vision-instruct'
};
