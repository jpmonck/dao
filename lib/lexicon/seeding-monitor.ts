/**
 * Seeding Monitor and Statistics Tracker
 * 
 * Tracks seeding performance and provides insights
 */

export interface BatchStats {
  requested: number;
  received: number;
  parsed: number;
  inserted: number;
  parseMethod: string;
  recovered: boolean;
  timestamp: Date;
}

export class SeedingMonitor {
  private stats = {
    totalRequests: 0,
    successfulParses: 0,
    fallbackParses: 0,
    failedParses: 0,
    totalRequested: 0,
    totalReceived: 0,
    totalParsed: 0,
    totalInserted: 0,
    averageSuccessRate: 0,
    parseMethods: {} as Record<string, number>,
  };

  private batchStats: BatchStats[] = [];

  /**
   * Log batch result
   */
  logBatchResult(
    requested: number,
    result: { entries: any[]; recovered: boolean; method: string },
    inserted: number
  ): void {
    // Ensure we have valid numbers
    const requestedNum = Number(requested) || 0;
    const receivedNum = Number(result.entries?.length) || 0;
    const insertedNum = Number(inserted) || 0;
    
    this.stats.totalRequests++;
    this.stats.totalRequested += requestedNum;
    this.stats.totalReceived += receivedNum;
    this.stats.totalParsed += receivedNum;
    this.stats.totalInserted += insertedNum;

    if (!result.recovered) {
      this.stats.successfulParses++;
    } else {
      this.stats.fallbackParses++;
    }

    // Track parse methods - normalize method name
    const methodKey = result.recovered ? `${result.method}_recovered` : result.method;
    this.stats.parseMethods[methodKey] = (this.stats.parseMethods[methodKey] || 0) + 1;

    // Calculate success rate safely
    const successRate = requestedNum > 0 ? (receivedNum / requestedNum) * 100 : 0;
    if (this.stats.totalRequests === 1) {
      this.stats.averageSuccessRate = successRate;
    } else {
      this.stats.averageSuccessRate =
        (this.stats.averageSuccessRate * (this.stats.totalRequests - 1) + successRate) / this.stats.totalRequests;
    }

    // Store batch stats
    this.batchStats.push({
      requested: requestedNum,
      received: receivedNum,
      parsed: receivedNum,
      inserted: insertedNum,
      parseMethod: result.method,
      recovered: result.recovered,
      timestamp: new Date(),
    });

    // Log batch summary
    console.log(`📊 Batch stats: ${receivedNum}/${requestedNum} words (${successRate.toFixed(1)}%)`);
    console.log(`   Parser: ${result.method} ${result.recovered ? '(recovered)' : '(direct)'}`);
    console.log(`   Inserted: ${insertedNum}/${receivedNum}`);
  }

  /**
   * Print comprehensive summary
   */
  printSummary(): void {
    // Ensure we have valid numbers
    const totalBatches = this.stats.totalRequests || 0;
    const totalRequested = this.stats.totalRequested || 0;
    const totalReceived = this.stats.totalReceived || 0;
    const totalParsed = this.stats.totalParsed || 0;
    const totalInserted = this.stats.totalInserted || 0;
    
    const avgSuccessRate = totalBatches > 0 
      ? (this.stats.averageSuccessRate || 0)
      : 0;
    
    const directParses = this.stats.successfulParses || 0;
    const fallbackParses = this.stats.fallbackParses || 0;
    
    console.log('\n📈 SEEDING SUMMARY');
    console.log('═'.repeat(50));
    console.log(`   Total batches: ${totalBatches}`);
    console.log(`   Total words requested: ${totalRequested}`);
    console.log(`   Total words received: ${totalReceived}`);
    console.log(`   Total words parsed: ${totalParsed}`);
    console.log(`   Total words inserted: ${totalInserted}`);
    console.log(`   Average success rate: ${avgSuccessRate.toFixed(1)}%`);
    
    if (totalBatches > 0) {
      console.log('\n   Parse Methods:');
      Object.entries(this.stats.parseMethods).forEach(([method, count]) => {
        const percentage = totalBatches > 0 ? ((count / totalBatches) * 100).toFixed(1) : '0.0';
        console.log(`     ${method}: ${count} (${percentage}%)`);
      });
      
      console.log('\n   Parse Quality:');
      const directPct = totalBatches > 0 ? ((directParses / totalBatches) * 100).toFixed(1) : '0.0';
      const fallbackPct = totalBatches > 0 ? ((fallbackParses / totalBatches) * 100).toFixed(1) : '0.0';
      console.log(`     Direct parses: ${directParses} (${directPct}%)`);
      console.log(`     Fallback parses: ${fallbackParses} (${fallbackPct}%)`);
      
      // Recent batch performance
      if (this.batchStats.length > 0) {
        const recentBatches = this.batchStats.slice(-10);
        const recentSuccessRate = recentBatches.length > 0
          ? recentBatches.reduce((sum, b) => sum + (b.requested > 0 ? (b.received / b.requested) : 0), 0) / recentBatches.length * 100
          : 0;
        console.log(`\n   Recent performance (last ${Math.min(10, recentBatches.length)} batches):`);
        console.log(`     Average success rate: ${recentSuccessRate.toFixed(1)}%`);
      }
    } else {
      console.log('\n   ⚠️  No batches were processed');
    }
    
    console.log('═'.repeat(50));
  }

  /**
   * Get current statistics
   */
  getStats() {
    return {
      ...this.stats,
      batchStats: this.batchStats,
    };
  }

  /**
   * Reset statistics
   */
  reset(): void {
    this.stats = {
      totalRequests: 0,
      successfulParses: 0,
      fallbackParses: 0,
      failedParses: 0,
      totalRequested: 0,
      totalReceived: 0,
      totalParsed: 0,
      totalInserted: 0,
      averageSuccessRate: 0,
      parseMethods: {},
    };
    this.batchStats = [];
  }
}

