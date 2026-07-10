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
      label: '빠른 이미지 생성',
      value: 'black-forest-labs/FLUX.1-schnell',
      description: '빠른 이미지 생성, MVP 기본값'
    },
    {
      label: '이미지 편집 / 참조 유지',
      value: 'black-forest-labs/FLUX.1-Kontext-dev',
      description: '캐릭터 유지, 이미지 수정, 스타일 변경'
    },
    {
      label: '고품질 이미지 생성',
      value: 'stabilityai/stable-diffusion-3.5-large',
      description: '고품질 이미지 생성'
    },
    {
      label: 'FLUX Dev',
      value: 'black-forest-labs/FLUX.1-dev',
      description: '고품질 테스트용'
    },
    {
      label: 'FLUX 2 Klein',
      value: 'black-forest-labs/flux.2-klein-4b',
      description: '최신 경량 이미지 생성 후보'
    }
  ],

  vision: [
    {
      label: '이미지/영상 분석',
      value: 'nvidia/cosmos3-nano-reasoner',
      description: '이미지와 영상 장면 이해'
    },
    {
      label: '멀티모달 분석',
      value: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      description: '이미지, 영상, 음성, 텍스트 이해'
    }
  ],

  video: [
    {
      label: '이미지 영상화',
      value: 'nvidia/cosmos3-nano',
      description: '이미지 또는 텍스트 기반 영상 생성'
    }
  ],

  ocr: [
    {
      label: '이미지 글자 인식',
      value: 'nvidia/nemotron-ocr-v2',
      description: 'OCR, 문서, 캡처 이미지 분석'
    }
  ]
};

export const DEFAULT_MODEL_SELECTION = {
  chat: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  coding: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  imageGeneration: 'black-forest-labs/FLUX.1-schnell',
  vision: 'nvidia/cosmos3-nano-reasoner',
  video: 'nvidia/cosmos3-nano',
  ocr: 'nvidia/nemotron-ocr-v2'
};