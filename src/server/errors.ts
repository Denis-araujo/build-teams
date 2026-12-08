export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

export class NotFoundError extends Error {
  constructor(message = 'Jogador não encontrado') {
    super(message)
    this.name = 'NotFoundError'
  }
}

/** O jogo mudou desde que o cliente o leu (outra aba, outro aparelho, finalização). */
export class ConflictError extends Error {
  constructor(message = 'O jogo foi alterado em outro lugar. Recarregue e tente de novo.') {
    super(message)
    this.name = 'ConflictError'
  }
}
