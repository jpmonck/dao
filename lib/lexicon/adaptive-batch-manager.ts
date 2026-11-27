/**
 * Adaptive Batch Size Manager
 * 
 * Dynamically adjusts batch sizes based on success rates
 */

export class AdaptiveBatchManager {
  private successRates: number[] = [];
  private currentBatchSize: number;
  private minBatchSize: number;
  private maxBatchSize: number;

  constructor(initialBatchSize: number = 30, minBatchSize: number = 15, maxBatchSize: number = 50) {
    this.currentBatchSize = initialBatchSize;
    this.minBatchSize = minBatchSize;
    this.maxBatchSize = maxBatchSize;
  }

  /**
   * Get optimal batch size based on recent performance
   */
  getOptimalBatchSize(): number {
    if (this.successRates.length < 5) {
      return this.currentBatchSize; // Need more data
    }

    const avgSuccess = this.successRates.reduce((a, b) => a + b, 0) / this.successRates.length;

    if (avgSuccess > 0.9) {
      // Increase batch size if successful (>90% success rate)
      this.currentBatchSize = Math.min(this.currentBatchSize + 5, this.maxBatchSize);
      console.log(`📈 Increasing batch size to ${this.currentBatchSize} (success rate: ${(avgSuccess * 100).toFixed(1)}%)`);
    } else if (avgSuccess < 0.7) {
      // Decrease batch size if struggling (<70% success rate)
      this.currentBatchSize = Math.max(this.currentBatchSize - 10, this.minBatchSize);
      console.log(`📉 Decreasing batch size to ${this.currentBatchSize} (success rate: ${(avgSuccess * 100).toFixed(1)}%)`);
    }

    return this.currentBatchSize;
  }

  /**
   * Record batch result
   */
  recordBatchResult(requested: number, received: number): void {
    const successRate = received / requested;
    this.successRates.push(successRate);

    // Keep only last 10 rates for rolling average
    if (this.successRates.length > 10) {
      this.successRates.shift();
    }
  }

  /**
   * Get current batch size
   */
  getCurrentBatchSize(): number {
    return this.currentBatchSize;
  }

  /**
   * Reset to initial batch size
   */
  reset(): void {
    this.successRates = [];
    this.currentBatchSize = 30;
  }
}

